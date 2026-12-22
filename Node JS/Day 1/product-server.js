import { createServer } from 'node:http';
import { URL } from 'node:url';

const products = [
    { id: 1, name: 'Laptop Dell', price: 15000000, category: 'electronics' },
    { id: 2, name: 'iPhone 15', price: 20000000, category: 'electronics' },
    { id: 3, name: 'Bàn phím cơ', price: 800000, category: 'accessories' },
    { id: 4, name: 'Chuột Logitech', price: 500000, category: 'accessories' },
    { id: 5, name: 'Màn hình Samsung', price: 5000000, category: 'electronics' },
    { id: 6, name: 'Tai nghe Bluetooth', price: 1200000, category: 'accessories' }
];

function sendJSON(res, statusCode, data) {
    res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data, null, 2));
}

const server = createServer((req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method;

    if (method !== 'GET') {
        res.setHeader('Allow', 'GET');

        return sendJSON(res, 405, { message: 'Method Not Allowed' });
    }

    if (pathname === '/products') {
        let result = [...products];

        const category = parsedUrl.searchParams.get('category');
        const maxPrice = parsedUrl.searchParams.get('maxPrice');

        if (category !== null) {
            if (!category.trim()) {
                return sendJSON(res, 400, { message: 'Category không được để trống' });
            }

            result = result.filter(product => product.category.toLowerCase() === category.trim().toLowerCase());
        }

        if (maxPrice !== null) {
            const price = Number(maxPrice);

            if (maxPrice.trim() === '' || !Number.isFinite(price) || price < 0) {
                return sendJSON(res, 400, { message: 'maxPrice phải là một số không âm hợp lệ' });
            }

            result = result.filter(product => product.price <= price);
        }

        return sendJSON(res, 200, {
            total: result.length,
            data: result
        });
    }

    const productMatch = pathname.match(/^\/products\/([^/]+)$/);

    if (productMatch) {
        const id = Number(productMatch[1]);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return sendJSON(res, 400, { message: 'ID sản phẩm không hợp lệ' });
        }

        const product = products.find(item => item.id === id);

        if (!product) {
            return sendJSON(res, 404, { message: 'Không tìm thấy sản phẩm' });
        }

        return sendJSON(res, 200, { data: product });
    }

    if (pathname === '/stats') {
        const totalProducts = products.length;
        const totalValue = products.reduce((sum, product) => sum + product.price, 0);
        const averagePrice = totalProducts > 0 ? totalValue / totalProducts : 0;

        return sendJSON(res, 200, { totalProducts, totalValue, averagePrice });
    }

    return sendJSON(res, 404, { message: 'Route không tồn tại' });
});

server.listen(3000, () => {
    console.log(`Server đang chạy tại http://localhost:3000`);
});
