import { products } from "./products.js";

export const importStock = (id, amount) => {
    const product = products.find(p => p.id === id);

    if (!product || !Number.isInteger(amount) || amount <= 0) {
        return false;
    }

    product.quantity += amount;
    return true;
};

export const exportStock = (id, amount) => {
    const product = products.find(p => p.id === id);

    if (!product || !Number.isInteger(amount) || amount <= 0 || amount > product.quantity) {
        return false;
    }

    product.quantity -= amount;
    return true;
};

export const getLowStock = threshold => products.filter(p => p.quantity < threshold);
