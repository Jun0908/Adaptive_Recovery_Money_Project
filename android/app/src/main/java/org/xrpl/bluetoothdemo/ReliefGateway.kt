package org.xrpl.bluetoothdemo

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

internal object ReliefGateway {
    suspend fun relay(claim: ReliefClaim): Settlement = withContext(Dispatchers.IO) {
        val conn = URL(BuildConfig.RELIEF_CLAIM_URL).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"
            conn.instanceFollowRedirects = false
            conn.setRequestProperty("Content-Type", "application/json")
            conn.connectTimeout = 8000
            conn.readTimeout = 30000
            conn.doOutput = true
            conn.outputStream.use { it.write(claim.bytes) }
            val status = conn.responseCode
            if (status == 422 || status == 409) return@withContext Settlement(PaymentStatus.PENDING, "請求を受理できませんでした。管理者に確認してください")
            check(status == 200)
            val result = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
            check(result.getString("claim_id") == claim.hash)
            val paid = result.getString("status") == "paid"
            val live = result.getString("mode") == "testnet"
            val detail = when {
                !paid -> "請求受付・未確定。通信復旧後にもう一度確認できます"
                live -> "Testnetで給付が確定しました"
                else -> "練習モードで給付を確認しました"
            }
            Settlement(if (paid && live) PaymentStatus.VALIDATED else PaymentStatus.PENDING, detail)
        } finally {
            conn.disconnect()
        }
    }
}
