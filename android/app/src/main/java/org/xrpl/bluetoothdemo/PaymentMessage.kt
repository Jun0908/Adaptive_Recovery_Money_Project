package org.xrpl.bluetoothdemo

import org.json.JSONObject
import org.json.JSONTokener
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.Locale

internal const val MAX_MESSAGE = 64 * 1024
internal const val ONE_XRP = "1000000"

internal data class PaymentMessage(
    val sender: String,
    val destination: String,
    override val hash: String,
    val lastLedger: Long,
    val txBlob: String,
    override val bytes: ByteArray,
) : RelayMessage {
    companion object {
        private val address = Regex("r[1-9A-HJ-NP-Za-km-z]{24,34}")
        private val transactionHash = Regex("[0-9a-fA-F]{64}")
        private val hex = Regex("[0-9a-fA-F]+")

        fun parse(bytes: ByteArray): PaymentMessage {
            require(bytes.size in 1..MAX_MESSAGE) { "ファイルのサイズが範囲外です" }
            val text = Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString()
            val tokens = JSONTokener(text)
            val json = tokens.nextValue()
            require(json is JSONObject && tokens.nextClean() == '\u0000') { "1件のJSONオブジェクトを選んでください" }
            require(json.get("version") == 1 && json.get("network") == "xrpl-testnet" &&
                json.get("type") == "signed-payment" && json.get("amountDrops") == ONE_XRP
            ) { "Testnet用の1 XRP送金ファイルを選んでください" }
            val sender = json.get("sender") as? String ?: error("送金元がありません")
            val destination = json.get("destination") as? String ?: error("受取先がありません")
            require(address.matches(sender) && address.matches(destination) && sender != destination) {
                "送金元または受取先が不正です"
            }
            val hash = json.get("hash") as? String ?: error("取引ハッシュがありません")
            val txBlob = json.get("txBlob") as? String ?: error("署名済みデータがありません")
            val lastLedger = when (val value = json.get("lastLedgerSequence")) {
                is Int -> value.toLong()
                is Long -> value
                else -> error("台帳の有効期限が不正です")
            }
            require(lastLedger in 1..0xffffffffL) { "台帳の有効期限が不正です" }
            require(transactionHash.matches(hash) && txBlob.length % 2 == 0 && hex.matches(txBlob)) {
                "取引ハッシュまたは署名済みデータの形式が不正です"
            }
            require(hash.equals(hashBlob(txBlob), ignoreCase = true)) { "署名済みデータと取引ハッシュが一致しません" }
            return PaymentMessage(sender, destination, hash.uppercase(Locale.ROOT), lastLedger, txBlob, bytes)
        }

        internal fun hashBlob(txBlob: String): String {
            val digest = MessageDigest.getInstance("SHA-512")
            digest.update(byteArrayOf(0x54, 0x58, 0x4e, 0)) // XRPL transaction ID prefix.
            val binary = ByteArray(txBlob.length / 2) { n ->
                txBlob.substring(2 * n, 2 * n + 2).toInt(16).toByte()
            }
            return digest.digest(binary).take(32).joinToString("") { "%02X".format(it) }
        }

    }
}
