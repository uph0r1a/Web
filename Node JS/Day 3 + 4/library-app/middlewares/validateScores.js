export const validateScores = (req, res, next) => {
    const scores = req.body?.scores;

    if (!Array.isArray(scores)) {
        return res.status(400).json({ error: "scores must be an array" });
    }

    return next();
};
