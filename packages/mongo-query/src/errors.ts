/** Thrown for every filter this package refuses to compile. */
export class MongoQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MongoQueryError';
  }
}
