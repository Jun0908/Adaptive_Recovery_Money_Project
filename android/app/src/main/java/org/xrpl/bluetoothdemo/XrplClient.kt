package org.xrpl.bluetoothdemo

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal enum class PaymentStatus(val label: String) {
    PENDING("Pending"),
    VALIDATED("Validated"),
    FAILED("Failed"),
    REVIEW("要確認")
}

internal data class Settlement(val status: PaymentStatus, val detail: String)

internal object XrplClient {
    private const val ENDPOINT = "https://s.altnet.rippletest.net:51234/"

    suspend fun submitAndCheck(payment: PaymentMessage): Settlement = withContext(Dispatchers.IO) {
        lookup(payment)?.let { return@withContext it }

        if (pastAdvertisedDeadline(payment)) {
            return@withContext Settlement(PaymentStatus.REVIEW, "台帳期限を超過しました。取引の確定履歴を確認してください")
        }
        val submitted = rpc("submit", JSONObject().put("tx_blob", payment.txBlob).put("fail_hard", false))
        val submittedHash = submitted.optJSONObject("tx_json")?.optString("hash").orEmpty()
        if (submittedHash.isNotEmpty() && !submittedHash.equals(payment.hash, ignoreCase = true)) {
            return@withContext Settlement(PaymentStatus.REVIEW, "提出応答の取引ハッシュが一致しません")
        }
        repeat(7) { attempt ->
            if (attempt > 0) delay(3_000)
            lookup(payment)?.let { return@withContext it }
        }
        if (pastAdvertisedDeadline(payment)) {
            Settlement(PaymentStatus.REVIEW, "台帳期限を超過しました。取引の確定履歴を確認してください")
        } else {
            val preliminary = submitted.optString("engine_result").ifEmpty { submitted.optString("error") }
            val suffix = if (preliminary.isEmpty()) "" else "（暫定結果 $preliminary）"
            Settlement(PaymentStatus.PENDING, "台帳確定待ち$suffix。再確認できます")
        }
    }

    private fun lookup(payment: PaymentMessage): Settlement? {
        val result = rpc("tx", JSONObject().put("transaction", payment.hash).put("binary", false))
        val error = result.optString("error")
        if (error == "txnNotFound") return null
        if (error.isNotEmpty()) throw IOException("取引照会エラー ($error)")
        return evaluate(result, payment)
    }

    internal fun evaluate(result: JSONObject, payment: PaymentMessage): Settlement? {
        if (result.opt("validated") != true) return null
        val transaction = result.optJSONObject("tx_json") ?: result
        val meta = result.optJSONObject("meta")
            ?: return Settlement(PaymentStatus.REVIEW, "確定結果に取引メタデータがありません")
        if (!result.optString("hash", transaction.optString("hash")).equals(payment.hash, ignoreCase = true)) {
            return Settlement(PaymentStatus.REVIEW, "台帳の取引ハッシュが一致しません")
        }
        val code = meta.optString("TransactionResult")
        if (code.isEmpty()) return Settlement(PaymentStatus.REVIEW, "台帳の取引結果コードがありません")
        if (code != "tesSUCCESS") return Settlement(PaymentStatus.FAILED, "台帳確定結果 $code")
        val amount = transaction.opt("DeliverMax") ?: transaction.opt("Amount")
        if (transaction.opt("TransactionType") != "Payment" ||
            transaction.opt("Account") != payment.sender ||
            transaction.opt("Destination") != payment.destination ||
            amount != ONE_XRP ||
            meta.opt("delivered_amount") != ONE_XRP
        ) return Settlement(PaymentStatus.REVIEW, "台帳の送金元・受取先・着金額を照合できません")
        return Settlement(PaymentStatus.VALIDATED, "決済完了 · 1 XRP · tesSUCCESS")
    }

    private fun pastAdvertisedDeadline(payment: PaymentMessage): Boolean {
        val result = rpc("ledger", JSONObject().put("ledger_index", "validated"))
        return result.opt("validated") == true && result.optLong("ledger_index") > payment.lastLedger
    }

    private fun rpc(method: String, params: JSONObject): JSONObject {
        val request = JSONObject()
            .put("method", method)
            .put("params", JSONArray().put(params.put("api_version", 2)))
        val connection = URL(ENDPOINT).openConnection() as HttpsURLConnection
        try {
            connection.requestMethod = "POST"
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 8_000
            connection.readTimeout = 8_000
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            connection.outputStream.use { it.write(request.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            if (status !in 200..299) throw IOException("Testnet HTTP $status")
            return connection.inputStream.bufferedReader(Charsets.UTF_8).use {
                JSONObject(it.readText()).getJSONObject("result")
            }
        } finally {
            connection.disconnect()
        }
    }
}
