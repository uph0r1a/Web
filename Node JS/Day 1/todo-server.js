import { createServer } from 'node:http';
import { existsSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const PORT = 3000;
const DATA_FILE = join(__dirname, 'todos.json');

function readTodos() {
    try {
        if (!existsSync(DATA_FILE)) {
            writeFileSync(DATA_FILE, '[]', 'utf8');
        }

        const data = readFileSync(DATA_FILE, 'utf8');
        const todos = JSON.parse(data);

        if (!Array.isArray(todos)) {
            throw new Error('Dữ liệu todos.json không hợp lệ');
        }

        return todos;
    } catch (error) {
        console.error('Lỗi đọc dữ liệu:', error.message);
        throw error;
    }
}

function saveTodos(todos) {
    const tempFile = DATA_FILE + '.tmp';
    writeFileSync(tempFile, JSON.stringify(todos, null, 2), 'utf8');
    renameSync(tempFile, DATA_FILE);
}

function sendJSON(res, statusCode, data) {
    res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });

    res.end(JSON.stringify(data));
}

function getRequestBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';

        req.on('data', chunk => {
            body += chunk;

            if (Buffer.byteLength(body) > 1024 * 1024) {
                reject(new Error('Request body quá lớn'));
                req.destroy();
            }
        });

        req.on('end', () => {
            try {
                const data = JSON.parse(body);

                if (data === null || typeof data !== 'object' || Array.isArray(data)) {
                    reject(new Error('Body phải là JSON object'));
                    return;
                }

                resolve(data);
            } catch (error) {
                reject(new Error('JSON không hợp lệ'));
            }
        });

        req.on('error', reject);
    });
}

function validateTodo(data, isUpdate = false) {
    const errors = [];
    const allowedFields = ['title', 'completed', 'priority'];

    for (const key of Object.keys(data)) {
        if (!allowedFields.includes(key)) {
            errors.push(`Trường ${key} không được hỗ trợ`);
        }
    }

    if (!isUpdate || data.title !== undefined) {
        if (typeof data.title !== 'string' || data.title.trim() === '') {
            errors.push('Title phải là chuỗi không được để trống');
        }
    }

    if (data.completed !== undefined) {
        if (typeof data.completed !== 'boolean') {
            errors.push('Completed phải là boolean');
        }
    } else if (!isUpdate) {
        data.completed = false;
    }

    if (data.priority !== undefined) {
        if (!Number.isInteger(data.priority) || data.priority < 1 || data.priority > 5) {
            errors.push('Priority phải là số nguyên từ 1 đến 5');
        }
    } else if (!isUpdate) {
        data.priority = 1;
    }

    return errors;
}

const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const method = req.method;

    try {
        let todos = readTodos();
        if (pathname === '/todos' && method === 'GET') {
            const completed = url.searchParams.get('completed');

            if (completed !== null) {
                if (completed !== 'true' && completed !== 'false') {
                    return sendJSON(res, 400, { message: 'completed chỉ nhận true hoặc false' });
                }

                todos = todos.filter(todo => todo.completed === (completed === 'true'));
            }

            return sendJSON(res, 200, {
                message: 'Lấy danh sách công việc thành công',
                total: todos.length,
                data: todos
            });
        }

        const todoMatch = pathname.match(/^\/todos\/(\d+)$/);

        if (todoMatch && method === 'GET') {
            const id = Number(todoMatch[1]);
            const todo = todos.find(item => item.id === id);

            if (!todo) {
                return sendJSON(res, 404, { message: 'Không tìm thấy công việc' });
            }

            return sendJSON(res, 200, {
                message: 'Lấy chi tiết công việc thành công',
                data: todo
            });
        }

        if (pathname === '/todos' && method === 'POST') {
            const body = await getRequestBody(req);
            const errors = validateTodo(body);

            if (errors.length > 0) {
                return sendJSON(res, 400, {
                    message: 'Dữ liệu không hợp lệ',
                    errors
                });
            }

            const newId = todos.length > 0 ? Math.max(...todos.map(todo => todo.id)) + 1 : 1;

            const newTodo = {
                id: newId,
                title: body.title.trim(),
                completed: body.completed,
                priority: body.priority
            };

            todos.push(newTodo);
            saveTodos(todos);

            return sendJSON(res, 201, {
                message: 'Thêm công việc thành công',
                data: newTodo
            });
        }

        if (todoMatch && method === 'PUT') {
            const id = Number(todoMatch[1]);
            const index = todos.findIndex(todo => todo.id === id);

            if (index === -1) {
                return sendJSON(res, 404, { message: 'Không tìm thấy công việc' });
            }

            const body = await getRequestBody(req);
            const errors = validateTodo(body, true);

            if (errors.length > 0) {
                return sendJSON(res, 400, {
                    message: 'Dữ liệu không hợp lệ',
                    errors
                });
            }

            const updatedTodo = {
                ...todos[index],
                ...body,
                title: body.title !== undefined ? body.title.trim() : todos[index].title
            };

            todos[index] = updatedTodo;

            saveTodos(todos);

            return sendJSON(res, 200, {
                message: 'Cập nhật công việc thành công',
                data: updatedTodo
            });
        }

        if (todoMatch && method === 'DELETE') {
            const id = Number(todoMatch[1]);
            const index = todos.findIndex(todo => todo.id === id);

            if (index === -1) {
                return sendJSON(res, 404, { message: 'Không tìm thấy công việc' });
            }

            const deletedTodo = todos[index];
            todos.splice(index, 1);
            saveTodos(todos);

            return sendJSON(res, 200, {
                message: 'Xóa công việc thành công',
                data: deletedTodo
            });
        }
        if (pathname === '/stats' && method === 'GET') {
            const total = todos.length;
            const completed = todos.filter(todo => todo.completed === true).length;
            const pending = todos.filter(todo => todo.completed === false).length;

            return sendJSON(res, 200, {
                message: 'Thống kê công việc thành công',
                data: {
                    total,
                    completed,
                    pending
                }
            });
        }
        return sendJSON(res, 404, { message: 'API không tồn tại' });

    } catch (error) {
        console.error(error);

        if (!res.headersSent && !res.destroyed) {
            const statusCode = error.message === 'Request body quá lớn' ? 413 : error.message === 'JSON không hợp lệ' || error.message === 'Body phải là JSON object' ? 400 : 500;
            sendJSON(res, statusCode, { message: error.message || 'Lỗi server' });
        }
    }
});

server.listen(PORT, () => {
    console.log(`Todo API đang chạy tại http://localhost:${PORT}`);
});
