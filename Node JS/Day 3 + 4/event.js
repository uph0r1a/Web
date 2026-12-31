const { EventEmitter } = require("node:events");
const events = new EventEmitter();

const logSearch = (keyword) => {
    console.log("Đã lưu:", keyword);
}

events.on("search-saved", logSearch);
events.once("search-saved", keyword => console.log("Lần đầu:", keyword));

events.emit("search-saved", "Node");
events.emit("search-saved", "Express");
events.off("search-saved", logSearch);
events.emit("search-saved", "MongoDB");
console.log("Kết thúc");
