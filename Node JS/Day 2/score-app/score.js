const students = [
    { name: "An", scores: [8, 7] },
    { name: "Bình", scores: [3, 5] },
    { name: "Chi", scores: [11, 7] },
    { name: "Dũng", scores: [8, 8] },
    { name: "Em", scores: [6, 7] },
    { name: "Hà" }
];

function calculateAverage(scores) {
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
}

const courseName = process.env.COURSE_NAME || "Node.js";

const averageScore = [];
let errorCount = 0;

console.log("Khóa học:", courseName);

for (const student of students) {
    try {
        if (!student || typeof student.name !== "string" || student.name.trim() === "") {
            throw new Error("Tên học viên không hợp lệ");
        }

        const name = student.name.trim();
        const average = calculateAverage(student.scores);

        averageScore.push(average);

        console.log(name, average);

    } catch (error) {
        errorCount++;
        console.error(student?.name || "Không có tên", error.message);
        process.exitCode = 1;
    }
}

const validCount = averageScore.length;

console.log("Số hợp lệ:", validCount);
console.log("Số lỗi:", errorCount);

if (validCount > 0) {
    const classAverage = averageScore.reduce((sum, score) => sum + score, 0) / validCount;
    console.log("Trung bình của lớp:", classAverage);
} else {
    console.log("Chưa có điểm hợp lệ");
}
