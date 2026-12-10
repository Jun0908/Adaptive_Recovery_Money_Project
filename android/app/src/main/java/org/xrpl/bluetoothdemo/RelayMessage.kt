package org.xrpl.bluetoothdemo

import org.json.JSONObject
import org.json.JSONTokener
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.nio.ByteBuffer

internal sealed interface RelayMessage {
    val hash: String
    val bytes: ByteArray

    companion object {
        fun parse(bytes: ByteArray): RelayMessage {
            require(bytes.size in 1..MAX_MESSAGE)
            val tokens = JSONTokener(Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString())
            val json = tokens.nextValue()
            require(json is JSONObject && tokens.nextClean() == '\u0000')
            return if (json.optString("type") == "relief-claim") ReliefClaim.parse(json, bytes)
            else PaymentMessage.parse(bytes)
        }

        fun read(input: InputStream): RelayMessage {
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(4096)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) return parse(output.toByteArray())
                require(output.size() + count <= MAX_MESSAGE) { "ファイルは64 KiBまでです" }
                output.write(buffer, 0, count)
            }
        }
    }
}

internal data class ReliefClaim(
    val wallet: String,
    override val hash: String,
    override val bytes: ByteArray,
) : RelayMessage {
    companion object {
        fun parse(json: JSONObject, bytes: ByteArray): ReliefClaim {
            require(json.get("version") == 1 && json.getString("network") == "xrpl-testnet")
            val id = json.getString("claim_id")
            val wallet = json.getString("wallet")
            require(id.matches(Regex("[0-9a-f]{32}")) && wallet.matches(Regex("r[1-9A-HJ-NP-Za-km-z]{24,34}")))
            require(json.getString("nonce").matches(Regex("[0-9a-f]{32}")))
            require(json.getString("public_key").matches(Regex("[0-9A-F]{66}")))
            require(json.getString("signature").matches(Regex("[0-9A-F]{128,144}")))
            return ReliefClaim(wallet, id, bytes)
        }
    }
}
