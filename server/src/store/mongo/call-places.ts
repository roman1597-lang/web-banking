// The `callplaces` collection (docs/db-schema.yaml, DbCallPlaces; D201):
// one document that lists every account holding a place among the month's
// video callers. One document, so that MongoDB checks the list and changes
// it in one step: two calls at once can neither share the last place nor
// take two, and a failed write leaves nothing to undo.

import { type Connection, Schema } from 'mongoose';
import type { CallPlace, CallPlaces, Store } from '../store';
import { isDuplicateKey } from './models';

interface CallPlacesDoc {
  _id: string;
  callers: CallPlace[];
}

const ID = 'site';

const placesSchema = new Schema<CallPlacesDoc>(
  {
    _id: { type: String, required: true },
    callers: {
      type: [
        new Schema<CallPlace>(
          {
            email: { type: String, required: true },
            demo: { type: Boolean, required: true },
            at: { type: Date, required: true },
          },
          { _id: false, strict: 'throw' },
        ),
      ],
      required: true,
    },
  },
  { versionKey: false, strict: 'throw' },
);

/** The store's one method for call places. */
export async function mongoCallPlaces(
  connection: Connection,
): Promise<Pick<Store, 'takeCallPlace'>> {
  const model = connection.model<CallPlacesDoc>(
    'CallPlaces',
    placesSchema,
    'callplaces',
  );
  await model.init();

  /** The one update; returns the list as it is afterwards. */
  async function update(me: CallPlace, { since, demo, site }: CallPlaces) {
    // An update written as steps (a "pipeline"), so that the second step
    // can test what the first one left. `$$c` = the entry being looked at.
    const others = {
      $filter: {
        input: '$callers',
        as: 'c',
        cond: { $ne: ['$$c.email', { $literal: me.email }] },
      },
    };
    const demos = {
      $filter: { input: '$callers', as: 'c', cond: '$$c.demo' },
    };
    const allowed = {
      $or: [
        // Already in the list: the place is kept, and renewed below.
        { $in: [{ $literal: me.email }, '$callers.email'] },
        {
          $and: [
            { $lt: [{ $size: '$callers' }, site] },
            ...(me.demo ? [{ $lt: [{ $size: demos }, demo] }] : []),
          ],
        },
      ],
    };
    const doc = await model
      .findOneAndUpdate(
        { _id: ID },
        [
          // Step 1: drop each place whose last call left the window.
          // `$ifNull` = an empty list when the document is new.
          {
            $set: {
              callers: {
                $filter: {
                  input: { $ifNull: ['$callers', []] },
                  as: 'c',
                  cond: { $gt: ['$$c.at', since] },
                },
              },
            },
          },
          // Step 2: add me, or leave the list as it is.
          {
            $set: {
              callers: {
                $cond: [
                  allowed,
                  // `$literal` = the text as it is, never read as `$field`.
                  { $concatArrays: [others, [{ $literal: me }]] },
                  '$callers',
                ],
              },
            },
          },
        ],
        { upsert: true, returnDocument: 'after', updatePipeline: true },
      )
      .lean<CallPlacesDoc>();
    if (!doc) throw new Error('takeCallPlace: no document after an upsert');
    return doc.callers;
  }

  return {
    async takeCallPlace(me, places) {
      let callers: CallPlace[];
      try {
        callers = await update(me, places);
      } catch (error) {
        // Two first calls ever, both creating the document: the loser's
        // second try finds it.
        if (!isDuplicateKey(error)) throw error;
        callers = await update(me, places);
      }
      if (callers.some((c) => c.email === me.email)) return undefined;
      return callers;
    },
  };
}
