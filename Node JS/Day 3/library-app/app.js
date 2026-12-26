import express from "express";

const app = express();
const searches = [];
let nextId = 1;

const port = process.env.PORT || 3000;
app.get("/searches", (req,res) => {
    res.json(searches)
})
app.listen(port, () => console.log("API đang chạy ở port", port));
