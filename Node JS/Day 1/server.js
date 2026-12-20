import http from "node:http";

const server = http.createServer((req,res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    if (req.url === "/") {
        res.statusCode = 200;
        res.end("Welcome to my first Node.js server");
    }else if (req.url === "/about") {
        res.writeHead(200, {"content-type": "text/plain"});
        res.end("404 Not Found");
    }else{
        res.statusCode = 404;
        res.end("Page not found");
    }
});

server.listen(3000, () => {
    console.log("Server is running at http://localhost:3000")
})