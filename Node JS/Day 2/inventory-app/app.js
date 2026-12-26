import { products } from "./products.js";
import { importStock, exportStock, getLowStock } from "./inventory.js";

console.log("Hàng sắp hết:");
console.log(getLowStock(5));

console.log("\nNhập thêm 1 Laptop:");
importStock(1, 1);
console.log(products.find(p => p.id === 1));

console.log("\nXuất 2 Laptop:");
exportStock(1, 2);
console.log(products.find(p => p.id === 1));
