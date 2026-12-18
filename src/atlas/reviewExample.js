// A small offline shop. Feed the real review tools a fixed patch and the
// import relationships in that example, without picking or reading a folder.
const shipping = {
  p: 'shipping.js',
  layer: 'logic',
  lang: 'JavaScript',
  status: 'modified',
  plus: 1,
  minus: 1,
  patch: [
    '@@ -1,4 +1,4 @@',
    ' export function shipping(total) {',
    '-  if (total >= 70) return 0;',
    '+  if (total >= 80) return 0;',
    '   return 5;',
    ' }',
  ].join('\n'),
};
const test = {
  p: 'shipping.test.js',
  layer: 'support',
  sub: 'tests',
  lang: 'JavaScript',
  status: 'modified',
  plus: 1,
  minus: 0,
  patch: [
    '@@ -1,2 +1,3 @@',
    " import { shipping } from './shipping.js';",
    ' assert.equal(shipping(60), 5);',
    '+assert.equal(shipping(75), 0);',
  ].join('\n'),
};

export const reviewExample = {
  all: [shipping, test],
  request: 'Make shipping free on orders of $80 or more.\nSend an email receipt.',
  links: {
    read: 2,
    total: 2,
    clipped: false,
    rows: [{ target: shipping.p, users: [], tests: [{ p: test.p }] }],
  },
};

// A reversible second pass through the very same comparison. The email
// request still has no supporting edit. This never touches a real folder.
export const correctedExample = {
  ...reviewExample,
  all: [shipping, { ...test, patch: test.patch.replace('shipping(75), 0', 'shipping(75), 5') }],
};
