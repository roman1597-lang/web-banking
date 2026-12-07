// The `chats` collection (docs/db-schema.yaml, DbChat; D142): its Mongoose
// model and the store's chat methods.

import { randomUUID } from 'node:crypto';
import { type Connection, type Model, Schema } from 'mongoose';
import { CHAT_TURNS_KEPT } from '../../limits';
import { maskPrivate } from '../../mask';
import {
  type CardOutcome,
  type Chat,
  type ChatTurn,
  SAVED_KINDS,
  type Store,
  type Vote,
} from '../store';
import { isDuplicateKey } from './models';

// A vote on an answer (D160). `_id: false` = Mongoose adds no id of its own.
const voteSchema = new Schema<Vote>(
  {
    value: { type: String, required: true, enum: ['up', 'down'] },
    firstAt: { type: Date, required: true },
  },
  { _id: false, strict: 'throw' },
);

// What a message or a confirmation did to a transfer card (D173).
const outcomeSchema = new Schema<CardOutcome>(
  {
    status: {
      type: String,
      required: true,
      enum: ['sent', 'cancelled', 'expired', 'refused'],
    },
    code: { type: String },
  },
  { _id: false, strict: 'throw' },
);

// `_id: false` = Mongoose adds no id of its own to each nested turn.
const turnSchema = new Schema<ChatTurn>(
  {
    id: { type: String, required: true },
    role: { type: String, required: true, enum: ['user', 'assistant'] },
    content: { type: String, required: true },
    kind: { type: String, enum: SAVED_KINDS },
    transfer: { type: outcomeSchema },
    traceId: { type: String },
    refused: { type: Boolean },
    vote: { type: voteSchema },
    at: { type: Date, required: true },
  },
  { _id: false, strict: 'throw' },
);

const chatSchema = new Schema<Chat>(
  {
    threadId: { type: String, required: true },
    // One chat per owner: the index refuses a second one, even in a race.
    owner: { type: String, required: true, unique: true },
    turns: { type: [turnSchema], required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, strict: 'throw' },
);
// TTL cleanup only: it can run late, so every read checks the date too.
chatSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** The chats model on `connection`; its indexes exist once it resolves. */
async function chatModel(connection: Connection): Promise<Model<Chat>> {
  const model = connection.model<Chat>('Chat', chatSchema, 'chats');
  await model.init();
  return model;
}

// The unique index can refuse a save twice over: an expired chat is still on
// disk, or another first message created the chat a moment earlier. Each
// needs one more try, so 3 cover both in one save, as long as every end is
// after its caller's `now` (checked below).
const TRIES = 3;

/** The store's chat methods. `Pick` = only these of Store's methods. */
export async function mongoChats(
  connection: Connection,
): Promise<Pick<Store, 'getChat' | 'chatThread' | 'addToChat' | 'setVote'>> {
  const chats = await chatModel(connection);

  return {
    async getChat(owner, now) {
      // `$gt` = strictly after: at its end exactly, a chat is over.
      const found = await chats
        .findOne({ owner, expiresAt: { $gt: now } }, { _id: 0 })
        .lean<Chat>();
      return found ?? undefined;
    },

    async chatThread(owner, now, expiresAt) {
      if (!owner || !(expiresAt > now)) {
        throw new Error('chatThread: needs an owner and an end after now');
      }
      for (let tries = 1; ; tries += 1) {
        try {
          // Finds the live chat or makes an empty one, atomically. The end
          // is set only on a new chat: only a saved message extends one.
          const chat = await chats
            .findOneAndUpdate(
              { owner, expiresAt: { $gt: now } },
              { $setOnInsert: { threadId: randomUUID(), turns: [], expiresAt } },
              { upsert: true, returnDocument: 'after', projection: { _id: 0 } },
            )
            .lean<Chat>();
          if (!chat) throw new Error('chatThread: the upsert returned none');
          return chat.threadId;
        } catch (error) {
          // As in addToChat: an expired chat on disk, or a new one made by
          // another request a moment earlier.
          if (!isDuplicateKey(error)) throw error;
          if (tries === TRIES) throw new Error('chatThread: E11000 every try');
          await chats.deleteOne({ owner, expiresAt: { $lte: now } });
        }
      }
    },

    async addToChat(owner, exchange, now, expiresAt) {
      // Mongoose checks neither the filter's fields nor `$max`. A chat saved
      // with no end would match no later save and never be cleaned up; one
      // that has already ended would fail parallel saves.
      // `!(a > b)` and not `a <= b`: it is also true for undefined and for
      // an invalid date.
      if (!owner || !(expiresAt > now)) {
        throw new Error('addToChat: needs an owner and an end after now');
      }
      const { question, answer, kind, traceId, refused, transfer } = exchange;
      const threadId = exchange.threadId ?? randomUUID();
      // On both turns or on neither, so a pair is never sent in half.
      const mark = refused ? { refused } : {};
      // Masked here, the one place that writes a chat, so no caller can
      // save the text as it was typed.
      const asked: ChatTurn = {
        id: randomUUID(),
        role: 'user',
        content: maskPrivate(question),
        ...mark,
        at: now,
      };
      const answered: ChatTurn = {
        id: randomUUID(),
        role: 'assistant',
        content: maskPrivate(answer),
        kind,
        // Each spread leaves its field out when there is none.
        ...(transfer ? { transfer } : {}),
        ...(traceId ? { traceId } : {}),
        ...mark,
        at: now,
      };
      for (let tries = 1; ; tries += 1) {
        try {
          // One atomic update, so two messages at once never mix: each adds
          // its pair whole. `upsert` = create the chat when none matches.
          // An expired one still on disk never matches, so the upsert tries
          // to create a second and the unique index refuses (caught below).
          await chats.updateOne(
            { owner, expiresAt: { $gt: now } },
            {
              // `$slice: -n` = keep only the newest n turns.
              $push: {
                turns: { $each: [asked, answered], $slice: -CHAT_TURNS_KEPT },
              },
              // `$max` = only ever later: of two messages at once, the
              // earlier one cannot shorten the chat.
              $max: { expiresAt },
              // Only when the upsert creates the chat.
              $setOnInsert: { threadId },
            },
            { upsert: true, runValidators: true },
          );
          return answered;
        } catch (error) {
          if (!isDuplicateKey(error)) throw error;
          // MongoDB's own message would put the owner's email in the log.
          if (tries === TRIES) throw new Error('addToChat: E11000 every try');
          // Remove the chat if it has expired, then try again. The date
          // filter protects one that another request has just started.
          await chats.deleteOne({ owner, expiresAt: { $lte: now } });
        }
      }
    },

    async setVote(owner, answerId, value, now) {
      // Only an answer with a trace takes a vote (PROGRESS.md, phase 8).
      const votable = {
        id: answerId,
        role: 'assistant',
        traceId: { $exists: true },
      };
      // One update, found by its owner, so a vote never reaches another
      // chat (D145). `$[t]` = the turn the array filter matches: one, since
      // ids are unique. `$min` sets `firstAt` when there is none and keeps
      // the earlier one when there is, so two votes at once keep one time.
      const chat = await chats
        .findOneAndUpdate(
          { owner, expiresAt: { $gt: now }, turns: { $elemMatch: votable } },
          {
            $set: { 'turns.$[t].vote.value': value },
            $min: { 'turns.$[t].vote.firstAt': now },
          },
          {
            arrayFilters: [{ 't.id': answerId }],
            returnDocument: 'after',
            projection: { _id: 0, turns: { $elemMatch: { id: answerId } } },
          },
        )
        .lean<Pick<Chat, 'turns'>>();
      const turn = chat?.turns[0];
      if (!turn?.traceId || !turn.vote) return undefined;
      return { traceId: turn.traceId, firstAt: turn.vote.firstAt };
    },
  };
}
