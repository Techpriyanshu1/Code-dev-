package com.codedev.ide.server

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.IBinder
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket

class LocalServerService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var serverSocket: ServerSocket? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val port = intent?.getIntExtra(EXTRA_PORT, 8080) ?: 8080
        val rootPath = intent?.getStringExtra(EXTRA_ROOT) ?: return START_NOT_STICKY
        startForeground(NOTIFICATION_ID, buildNotification(port))
        startLoopbackServer(File(rootPath), port)
        return START_NOT_STICKY
    }

    private fun startLoopbackServer(docRoot: File, port: Int) {
        serverSocket?.close()
        scope.launch {
            val loopback = InetAddress.getByName("127.0.0.1")
            val socket = ServerSocket(port, 50, loopback)
            serverSocket = socket
            while (isActive && !socket.isClosed) {
                val client = try {
                    socket.accept()
                } catch (_: Exception) {
                    break
                }
                launch { handleClient(client, docRoot) }
            }
        }
    }

    private fun handleClient(socket: Socket, docRoot: File) {
        socket.use { s ->
            val reader = BufferedReader(InputStreamReader(s.getInputStream()))
            val requestLine = reader.readLine() ?: return
            val path = requestLine.split(" ").getOrNull(1)?.substringBefore("?") ?: "/"
            val targetName = if (path == "/" || path.isBlank()) "index.html" else path.trimStart('/')
            val file = File(docRoot, targetName).canonicalFile
            val out = s.getOutputStream()

            if (!file.path.startsWith(docRoot.canonicalPath + File.separator) || !file.exists()) {
                val msg = "404 Not Found"
                out.write("HTTP/1.1 404 Not Found\r\nContent-Length: ${msg.length}\r\n\r\n$msg".toByteArray())
                return
            }
            val bytes = file.readBytes()
            out.write("HTTP/1.1 200 OK\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n".toByteArray())
            out.write(bytes)
            out.flush()
        }
    }

    private fun buildNotification(port: Int): Notification {
        val channelId = "codedev_server"
        val mgr = getSystemService(NotificationManager::class.java)
        mgr.createNotificationChannel(
            NotificationChannel(channelId, "Local Dev Server", NotificationManager.IMPORTANCE_LOW)
        )
        return NotificationCompat.Builder(this, channelId)
            .setContentTitle("Code Dev Server Running")
            .setContentText("Serving on http://127.0.0.1:$port/")
            .setSmallIcon(android.R.drawable.ic_media_play)
            .build()
    }

    override fun onDestroy() {
        serverSocket?.close()
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_PORT = "port"
        const val EXTRA_ROOT = "root"
        const val NOTIFICATION_ID = 4040
    }
}
