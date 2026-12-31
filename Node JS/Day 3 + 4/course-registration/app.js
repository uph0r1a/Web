const express = require("express");

const app = express();
const port = process.env.PORT || 3001;
const registrations = [];

app.use(express.json());

const validateRegistration = (req, res, next) => {
    for (const field of ["name", "email", "course"]) {
        const value = req.body?.[field];
        if (typeof value !== "string" || !value.trim()) {
            return res.status(400).json({ error: `Thiếu hoặc sai field ${field}` });
        }
    }
    return next();
};

app.post("/register", validateRegistration, (req, res) => {
    const name = req.body.name.trim();
    const email = req.body.email.trim().toLowerCase();
    const course = req.body.course.trim();

    const duplicate = registrations.some(registration => registration.email === email && registration.course === course);

    if (duplicate) {
        return res.status(409).json({ error: "Đã đăng ký khóa học này" });
    }

    const registration = { name, email, course };
    registrations.push(registration);
    return res.status(201).json(registration);
});

app.get("/registrations", (req, res) => {
    return res.status(200).json(registrations);
});

app.use((req, res) => {
    return res.status(404).json({ error: "Route not found" });
});

app.listen(port, () => {
    console.log(`Course registration API running on port ${port}`);
});
