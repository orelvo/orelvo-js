import { IResolvers, MercuriusOptions } from 'mercurius';
import { configs, isDevEnv } from '@/configs';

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
  graphiql: isDevEnv(),
};
