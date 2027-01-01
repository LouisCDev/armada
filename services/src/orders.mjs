import { randomUUID } from 'node:crypto';

export function memoryOrders() {
  const orders = new Map();
  return { save: async (o) => orders.set(o.id, o), get: async (id) => orders.get(id), publish: async () => {} };
}

export async function awsOrders({ table, queueUrl }) {
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, GetCommand, PutCommand } = await import('@aws-sdk/lib-dynamodb');
  const { SendMessageCommand, SQSClient } = await import('@aws-sdk/client-sqs');
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const sqs = new SQSClient({});
  return {
    save: (order) => db.send(new PutCommand({ TableName: table, Item: order })),
    get: async (id) => (await db.send(new GetCommand({ TableName: table, Key: { id } }))).Item,
    publish: (order) => sqs.send(new SendMessageCommand({ QueueUrl: queueUrl, MessageBody: JSON.stringify({ id: order.id }) })),
  };
}

export function orderRoutes(store, reserve) {
  return [
    ['POST', /^\/orders$/, async ({ body, inc }) => {
      const { item, quantity } = body;
      const reserved = await reserve({ item, quantity });
      if (reserved.status !== 200) return [reserved.status, reserved.body];
      const order = { id: randomUUID(), item, quantity, status: 'accepted' };
      await store.save(order);
      await store.publish(order);
      inc('armada_orders_total');
      return [201, order];
    }],
    ['GET', /^\/orders\/([0-9a-f-]{36})$/, async ({ params }) => {
      const order = await store.get(params[0]);
      return order ? [200, order] : [404, { error: 'No such order' }];
    }],
  ];
}
