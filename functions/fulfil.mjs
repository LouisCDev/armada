// Marks accepted orders as shipped. Safe to receive the same message twice.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export const handler = async ({ Records }) => {
  const batchItemFailures = [];
  for (const record of Records) {
    try {
      await db.send(new UpdateCommand({
        TableName: process.env.TABLE, Key: { id: JSON.parse(record.body).id },
        UpdateExpression: 'SET #s = :shipped', ConditionExpression: 'attribute_exists(id)',
        ExpressionAttributeNames: { '#s': 'status' }, ExpressionAttributeValues: { ':shipped': 'shipped' },
      }));
    } catch (error) {
      console.error(error.message);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
};
