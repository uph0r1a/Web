import http from "node:http";

const server = http.createServer((req, res) => {
    console.log(req.method, req.url);

    res.writeHead(200, { "content-type": "text/plain" });
    res.end("Request received");
});

server.listen(3000, () => {
    console.log("Server is running at http://localhost:3000");
})