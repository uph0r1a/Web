import http from "node:http";

const products = [];
let nextId = 1;

const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");

    res.setHeader("Content-Type", "application/json");

    if (req.method === "POST" && url.pathname === "/products") {
        let body = "";

        req.on("data", chunk => { body += chunk; });

        req.on("end", () => {
            let data;

            try {
                data = JSON.parse(body);
            } catch {
                res.writeHead(400);
                return res.end(JSON.stringify({ error: "Invalid JSON" }));
            }

            const { name, price } = data ?? {};

            if (typeof name !== "string" || !name.trim()) {
                res.writeHead(400);
                return res.end(JSON.stringify({ error: "Invalid product name" }));
            }

            if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) {
                res.writeHead(400);
                return res.end(JSON.stringify({ error: "Invalid product price" }));
            }

            const product = {
                id: nextId++,
                name: name.trim(),
                price
            };

            products.push(product);

            res.writeHead(201);
            return res.end(JSON.stringify(product));
        });

        return;
    }

    if (req.method === "GET" && url.pathname === "/products") {
        const maxPriceParam = url.searchParams.get("maxPrice");

        if (maxPriceParam === null) {
            res.writeHead(200);
            return res.end(JSON.stringify(products));
        }

        const maxPrice = Number(maxPriceParam);

        if (maxPriceParam.trim() === "" || !Number.isFinite(maxPrice) || maxPrice <= 0) {
            res.writeHead(400);
            return res.end(JSON.stringify({ error: "Invalid maxPrice" }));
        }

        const filteredProducts = products.filter(product => product.price <= maxPrice);

        res.writeHead(200);
        return res.end(JSON.stringify(filteredProducts));
    }

    res.writeHead(404);
    return res.end(JSON.stringify({ error: "Route not found" }));
});

server.listen(3000, () => {
    console.log("Product API running on port 3000");
});
