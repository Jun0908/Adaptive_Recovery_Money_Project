package org.xrpl.bluetoothdemo

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONObject
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.spec.ECGenParameterSpec

private const val DESK = "karakuwa-01"
private const val GRANT = "kesennuma-supply-v1"
private const val DID = "did:example:kesennuma-household-a"
private val tokenPattern = Regex("[0-9a-f]{32}")

internal data class DeskQr(val session: String, val expiresAt: Long) {
    fun request() = JSONObject().put("type", "bluetruth-request").put("session", session)

    fun validate(challenge: String) {
        val fields = challenge.split('\n')
        require(fields.size == 10 && fields.take(7) ==
            listOf("ARM/bluetruth/v1", DESK, GRANT, DID, "water", "1", session))
        require(tokenPattern.matches(fields[7]))
        val issued = fields[8].toLong()
        val expiry = fields[9].toLong()
        val now = System.currentTimeMillis() / 1000
        require(issued <= now + 30 && expiry >= now && expiry <= expiresAt && expiry - issued in 1..90)
    }

    companion object {
        fun parse(text: String): DeskQr {
            val json = JSONObject(text)
            require(json.getInt("v") == 1 && json.getString("desk") == DESK)
            val session = json.getString("session")
            val expiry = json.getLong("exp")
            val now = System.currentTimeMillis() / 1000
            require(tokenPattern.matches(session) && expiry in now..(now + 150))
            return DeskQr(session, expiry)
        }
    }
}

internal class DeskIdentity {
    private val alias = "bluetruth-household-a"
    private val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    @Synchronized
    private fun ensureKey() {
        if (!keyStore.containsAlias(alias)) {
            KeyPairGenerator.getInstance("EC", "AndroidKeyStore").apply {
                initialize(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
                    .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_SHA256).build())
                generateKeyPair()
            }
        }
    }

    fun publicKey(): String {
        ensureKey()
        return keyStore.getCertificate(alias).publicKey.encoded.toHex()
    }

    fun proof(qr: DeskQr, challenge: String): JSONObject {
        qr.validate(challenge)
        return sign("bluetruth-proof", challenge)
    }

    fun enrollmentProof(challenge: String): JSONObject {
        val fields = challenge.split('\n')
        val now = System.currentTimeMillis() / 1000
        require(fields.size == 9 && fields.take(4) == listOf("ARM/bluetruth-enrollment/v1", DESK, GRANT, DID))
        require(tokenPattern.matches(fields[4]) && fields[5] == publicKey())
        require(fields[6].matches(Regex("r[1-9A-HJ-NP-Za-km-z]{24,34}")) && tokenPattern.matches(fields[7]))
        require(fields[8].toLong() in now..(now + 150))
        return sign("bluetruth-enrollment-proof", challenge)
    }

    private fun sign(type: String, challenge: String): JSONObject {
        ensureKey()
        val der = Signature.getInstance("SHA256withECDSA").apply {
            initSign(keyStore.getKey(alias, null) as java.security.PrivateKey)
            update(challenge.toByteArray(Charsets.UTF_8))
        }.sign()
        return JSONObject().put("type", type).put("challenge", challenge)
            .put("signature", rawSignature(der).toHex())
    }
}

private fun ByteArray.toHex() = joinToString("") { "%02x".format(it.toInt() and 0xff) }

// Android emits a DER sequence of two positive integers. Web Crypto expects fixed-width r || s.
internal fun rawSignature(der: ByteArray): ByteArray {
    require(der.size in 8..72 && der[0].toInt() == 0x30 && der[1].toInt() == der.size - 2)
    var offset = 2
    val raw = ByteArray(64)
    repeat(2) { index ->
        require(offset + 2 <= der.size && der[offset++].toInt() == 2)
        val length = der[offset++].toInt()
        require(length in 1..33 && offset + length <= der.size)
        val padding = if (length == 33) 1 else 0
        require(padding == 0 || der[offset].toInt() == 0)
        der.copyInto(raw, index * 32 + 32 - length + padding, offset + padding, offset + length)
        offset += length
    }
    require(offset == der.size)
    return raw
}
