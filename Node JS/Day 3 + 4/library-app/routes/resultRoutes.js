import express from "express";
import { validateScores } from "../middlewares/validateScores.js";
import { calculateAverage } from "../services/calculateAverage.js";

export const router = express.Router();

router.post("/", validateScores, (req, res) => {
    try {
        const average = calculateAverage(req.body.scores);
        return res.status(200).json({ average });
    } catch (error) {
        return res.status(400).json({ error: error.message });
    }
});
