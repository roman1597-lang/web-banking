// The assistant eval's MongoDB (box 95, D183): an address on this machine
// only, with no option but replicaSet, and a direct connection, so a run
// can never drop a database elsewhere. The connection test uses the
// test's in-memory MongoDB.
import os = require('node:os');
import { describe, expect, it } from '@jest/globals';
import { openBank } from '../src/admin/assistant-eval-bank';
import { connectEval, evalMongoUri } from '../src/admin/assistant-eval-wiring';

const LOCAL = 'mongodb://127.0.0.1:27017/';

describe("the eval's MongoDB is on this machine only (WB-200)", () => {
  it.each([
    'mongodb://127.0.0.1:41234/?replicaSet=testset',
    'mongodb://localhost:27017',
    'mongodb://[::1]:27017/eval',
    'mongodb://user:p%40ss@127.0.0.1:27017/',
    'mongodb://127.0.0.1:1/?REPLICASET=rs', // option names in any case, as the driver reads them
  ])('takes %s', (uri) => {
    expect(evalMongoUri({ EVAL_MONGODB_URI: uri })).toBe(uri);
  });

  it.each([
    ['no address', undefined],
    ['Atlas', 'mongodb+srv://cluster0.abcde.mongodb.net/bank'],
    ['another host', 'mongodb://db.example.com:27017'],
    ['one host of several', 'mongodb://127.0.0.1:27017,db.example.com:27017/?replicaSet=rs'],
    // A direct connection takes one host; the driver would throw later.
    ['two hosts, both here', 'mongodb://127.0.0.1:27017,localhost:27018/?replicaSet=rs'],
    ['a host that starts like this one', 'mongodb://127.0.0.1.example.com:27017'],
    ['this machine as the user name', 'mongodb://127.0.0.1@db.example.com:27017'],
    ['another scheme', 'http://127.0.0.1:27017'],
    ['a proxy', 'mongodb://127.0.0.1:27017/?proxyHost=db.example.com&proxyPort=1080'],
    ['a proxy in capitals', 'mongodb://127.0.0.1:27017/?replicaSet=rs&PROXYHOST=db.example.com'],
    ['a load balancer', 'mongodb://127.0.0.1:27017/?loadBalanced=true'],
  ])('refuses %s, and never prints the address', (_name, uri) => {
    const check = () => evalMongoUri({ EVAL_MONGODB_URI: uri });
    expect(check).toThrow(/EVAL_MONGODB_URI/);
    expect(check).not.toThrow(/example|abcde/);
  });

  it("refuses LangChain's logging settings, as the server does", () => {
    const env = { EVAL_MONGODB_URI: LOCAL, LANGSMITH_TRACING: 'false' };
    expect(() => evalMongoUri(env)).toThrow(/LANGSMITH_TRACING/);
  });
});

describe("the eval's own connection", () => {
  it('goes to its address only, and holds the bank, transactions too', async () => {
    const uri = process.env.MONGO_TEST_URI!; // the in-memory set's, with its replicaSet
    // `runtimeAdapters`: as test/mongo.ts, for Jest's sandbox.
    const own = await connectEval(uri, { runtimeAdapters: { os } });
    try {
      // No replica-set discovery: the server can't add hosts (the review).
      expect(own.getClient().options.directConnection).toBe(true);
      const you = { email: 'you@example.com', balanceAgorot: 1_000 };
      const others = [{ email: 'dana@example.com', balanceAgorot: 0 }];
      const history = [{ fromEmail: you.email, toEmail: 'dana@example.com', amountAgorot: 500 }];
      const bank = await openBank(own, { you, others, history }); // a transfer is a transaction
      await bank.drop();
    } finally {
      await own.close();
    }
  });

  it('refuses an address off this machine', async () => {
    await expect(connectEval('mongodb://db.example.com:27017')).rejects.toThrow(/EVAL_MONGODB_URI/);
  });
});
