import http from "node:http";

const products = [
    {
        "id": 1,
        "name": "iPhone 16",
        "price": 19990000,
        "category": "Electronics"
    },
    {
        "id": 2,
        "name": "Samsung Galaxy S24",
        "price": 17990000,
        "category": "Electronics"
    },
    {
        "id": 3,
        "name": "Nike Air Force 1",
        "price": 2500000,
        "category": "Shoes"
    },
    {
        "id": 4,
        "name": "Mechanical Keyboard",
        "price": 1500000,
        "category": "Accessories"
    },
    {
        "id": 5,
        "name": "Apple",
        "price": 30000,
        "category": "Fruit"
    }
]

const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost:3000");
    const arr = url.pathname.split("/");
    const searchCategory = url.searchParams.get("category").toLowerCase();
    const searchPrice = url.searchParams.get("maxPrice") ?  Number(url.searchParams.get("maxPrice")) : null;

    if (url.pathname === "/products") {
        if (searchCategory) {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify(products.filter((p) => p.category.toLowerCase() === searchCategory), null, 2));
            return
        } else if (searchPrice === null) {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify(products.filter((p) => p.price <= searchPrice), null, 2))
            return;
        }
        else {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify(products, null, 2))
            return;
        }
    }

    if (arr[1] === "products") {
        if (arr[2] && Number.isInteger(Number(arr[2].trim()))) {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify(products.find((p) => p.id === Number(arr[2].trim())), null, 2))
            return;
        } else if (arr[2] && products.find((p) => p.id === Number(arr[2].trim())) === undefined) {
            res.writeHead(404, { "content-type": "text/plain" });
            res.end("404 Not found");
            return;
        } else {
            res.writeHead(400, { "content-type": "text/plain" });
            res.end("400 Bad Request");
            return;
        }
    } else {
        res.writeHead(400, { "content-type": "text/plain" });
        res.end("400 Bad Request");
        return;
    }
});

server.listen(3000, () => {
    console.log("Server is running at http://localhost:3000")
})