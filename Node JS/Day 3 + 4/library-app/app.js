import express from "express";
import { router as resultRoutes } from "./routes/resultRoutes.js";

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

const searches = [];
let nextId = 1;

const parsePositiveInteger = (value) => {
    if (typeof value !== "string" || !/^[0-9]+$/.test(value)) return null;
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
};

app.get("/search", (req, res) => {
    const keyword = req.query.q;
    if (typeof keyword !== "string" || !keyword.trim()) {
        return res.status(400).json({ error: "Missing keyword" });
    }

    let page = 1;
    if (req.query.page !== undefined) {
        page = parsePositiveInteger(req.query.page);
        if (page === null) return res.status(400).json({ error: "Invalid page" });
    }

    return res.status(200).json({ q: keyword.trim(), page });
});

app.post("/searches", (req, res) => {
    const keyword = req.body?.keyword;
    if (typeof keyword !== "string" || !keyword.trim()) {
        return res.status(400).json({ error: "Keyword is required" });
    }

    const trimmedKeyword = keyword.trim();
    if (searches.some(search => search.keyword.toLowerCase() === trimmedKeyword.toLowerCase())) {
        return res.status(409).json({ error: "Duplicate keyword" });
    }

    const search = { id: nextId++, keyword: trimmedKeyword };
    searches.push(search);
    if (searches.length > 5) searches.shift();
    return res.status(201).json(search);
});

app.get("/searches", (req, res) => res.status(200).json(searches));

app.get("/searches/stats", (req, res) => {
    if (searches.length === 0) {
        return res.status(200).json({ count: 0, last: null, longestKeyword: null });
    }
    const last = searches[searches.length - 1];
    const longest = searches.reduce((current, search) => search.keyword.length > current.keyword.length ? search : current);
    return res.status(200).json({ count: searches.length, last, longestKeyword: longest.keyword });
});

app.get("/searches/:id", (req, res) => {
    const id = parsePositiveInteger(req.params.id);
    if (id === null) return res.status(400).json({ error: "Invalid id" });
    const search = searches.find(item => item.id === id);
    if (!search) return res.status(404).json({ error: "Search not found" });
    return res.status(200).json(search);
});

app.delete("/searches/:id", (req, res) => {
    const id = parsePositiveInteger(req.params.id);
    if (id === null) return res.status(400).json({ error: "Invalid id" });
    const index = searches.findIndex(item => item.id === id);
    if (index === -1) return res.status(404).json({ error: "Search not found" });
    searches.splice(index, 1);
    return res.status(204).end();
});

app.use("/student-result", resultRoutes);

app.get("/students/:id", (req, res) => {
    return res.json({ id: req.params.id, term: req.query.term });
});

app.use((req, res) => res.status(404).json({ error: "Route not found" }));

app.listen(port, () => console.log(`API running on port ${port}`));
