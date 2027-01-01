export function inventoryRoutes(stock = { anchor: 50, compass: 40, sextant: 5 }) {
  return [
    ['GET', /^\/stock$/, async () => [200, stock]],
    ['POST', /^\/reserve$/, async ({ body }) => {
      const { item, quantity } = body;
      if (!Object.hasOwn(stock, item) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) return [400, { error: 'Unknown item or quantity' }];
      if (stock[item] < quantity) return [409, { error: 'Out of stock' }];
      stock[item] -= quantity;
      return [200, { item, remaining: stock[item] }];
    }],
  ];
}
