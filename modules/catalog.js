// SYNTHETIC DEMO DATA, not real shop data. Money: integer IDR units.
export const CATALOG = [
  { itemLabel: "Coffee Sachet", aliases: ["coffee sachet","coffee","kopi sachet","kopi"], unitCost: 1200, unitPrice: 1500, packSize: 10, qtyRemaining: 40, qtySold: 10, dailyRate: 3 },
  { itemLabel: "Indomie Goreng", aliases: ["indomie goreng","indomie","mie goreng","fried noodles"], unitCost: 2900, unitPrice: 3500, packSize: 5, qtyRemaining: 25, qtySold: 15, dailyRate: 4 },
  { itemLabel: "Sugar 1kg", aliases: ["granulated sugar","sugar","gula pasir","gula"], unitCost: 14000, unitPrice: 16000, packSize: 1, qtyRemaining: 8, qtySold: 2, dailyRate: 0.5 },
  { itemLabel: "Rice 5kg", aliases: ["rice 5kg","rice","beras 5kg","beras"], unitCost: 68000, unitPrice: 75000, packSize: 1, qtyRemaining: 5, qtySold: 1, dailyRate: 0.3 },
  { itemLabel: "UHT Milk", aliases: ["uht milk","milk","susu uht","susu"], unitCost: 5500, unitPrice: 6500, packSize: 6, qtyRemaining: 0, qtySold: 24, dailyRate: 2 },
  { itemLabel: "Chicken Eggs", aliases: ["chicken eggs","eggs","egg","telur ayam","telur"], unitCost: 2200, unitPrice: 2500, packSize: 10, qtyRemaining: 30, qtySold: 20, dailyRate: 5 },
  { itemLabel: "Cooking Oil 1L", aliases: ["cooking oil","oil","minyak goreng","minyak"], unitCost: 17000, unitPrice: 19000, packSize: 1, qtyRemaining: 6, qtySold: 4, dailyRate: 0.8 },
  { itemLabel: "Bath Soap", aliases: ["bath soap","soap","sabun mandi","sabun"], unitCost: 3500, unitPrice: 4200, packSize: 6, qtyRemaining: 18, qtySold: 6, dailyRate: 1 },
].map((it, i) => ({ batchId: i, ...it }));
