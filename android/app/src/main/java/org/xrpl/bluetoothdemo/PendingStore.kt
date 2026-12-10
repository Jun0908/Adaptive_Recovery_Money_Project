package org.xrpl.bluetoothdemo

import android.content.Context
import org.json.JSONObject

internal data class ReceivedPayment(val message: RelayMessage, val result: Settlement)

internal class PendingStore(context: Context) {
    private val prefs = context.getSharedPreferences("received_payments", Context.MODE_PRIVATE)

    fun list(): List<ReceivedPayment> = synchronized(lock) {
        prefs.all.values.mapNotNull { value ->
            runCatching {
                val json = JSONObject(value as String)
                val message = RelayMessage.parse(json.getString("message").toByteArray(Charsets.UTF_8))
                val result = Settlement(
                    PaymentStatus.valueOf(json.getString("status")),
                    json.getString("detail"),
                )
                ReceivedPayment(message, result)
            }.getOrNull()
        }.sortedBy { it.message.hash }
    }

    fun receive(message: RelayMessage): Boolean = synchronized(lock) {
        if (prefs.contains(message.hash)) return false
        write(message, Settlement(PaymentStatus.PENDING,
            if (message is ReliefClaim) "請求受付・未確定" else "受信済み・未決済"))
        true
    }

    fun update(message: RelayMessage, result: Settlement) = synchronized(lock) {
        write(message, result)
    }

    private fun write(message: RelayMessage, result: Settlement) {
        val json = JSONObject()
            .put("message", message.bytes.toString(Charsets.UTF_8))
            .put("status", result.status.name)
            .put("detail", result.detail)
        check(prefs.edit().putString(message.hash, json.toString()).commit()) { "取引を保存できませんでした" }
    }

    private companion object {
        val lock = Any()
    }
}
