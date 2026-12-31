export const calculateAverage = (scores) => {
    if (!Array.isArray(scores) || scores.length !== 2) {
        throw new Error("Cần đúng hai điểm");
    }

    const numbers = scores.map(value => {
        if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") {
            throw new Error("Điểm bị thiếu hoặc sai kiểu");
        }

        const number = Number(value);
        if (!Number.isFinite(number) || number < 0 || number > 10) {
            throw new Error("Điểm phải từ 0 đến 10");
        }
        return number;
    });

    return (numbers[0] + numbers[1]) / 2;
};
