import http from "node:http";

const server = http.createServer((req, res) => {
    if (req.url === "/") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("Welcome to Node.js");
    } else if (req.url === "/about") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("About Server-side Development");
    } else if (req.url === "/contact") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("Phone number: 0987654321");
    } else if (req.url === "/nodejs") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("Node.js is a JavaScript runtime environment");
    } else {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("404 Not Found");
    }
});

server.listen(3000, () => {
    console.log("Server is running at http://localhost:3000");
});