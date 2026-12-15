import { IResolvers, MercuriusOptions } from 'mercurius';
import { configs } from '@/configs';

const schema = /* GraphQL */ `
  type Query {
    hello(name: String): String!
    version: String!
  }
`;

const resolvers: IResolvers = {
  Query: {
    hello: (_root, { name }: { name?: string | null }) => `Hello, ${name ?? 'world'}!`,
    version: () => configs.version,
  },
};

export const graphqlOptions: MercuriusOptions = {
  schema,
  resolvers,
  // GraphiQL IDE at /graphiql, off in production
  graphiql: configs.env !== 'production',
};
