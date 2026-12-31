import { error } from "node:console";
import http from "node:http"

http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    res.setHeader("Content-Type", "application/json")
    if (req.method !== "GET" || url.pathname !== "/search") {
        res.writeHead(404)
        return res.end(JSON.stringify({ error: "Route not found" }))
    }
    const q = url.searchParams.get("q")?.trim()
    res.writeHead(q ? 200 : 400)
    res.end(JSON.stringify(q ? { q } : { error: "Missing keyword" }))
}).listen(3000)