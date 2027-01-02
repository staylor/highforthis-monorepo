import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import {
  acceptTestSession,
  get,
  invalid,
  post,
  stubGraphQL,
} from '#/actions/admin/controller.fixtures.ts';

const connection = (...nodes: object[]) => ({
  count: nodes.length,
  edges: nodes.map((node) => ({ node })),
  pageInfo: { hasNextPage: false },
});

const pizza = { id: 'c1', name: 'Pizza', slug: 'pizza' };
const carrollGardens = { id: 'n1', name: 'Carroll Gardens', slug: 'carroll-gardens' };
const choices = {
  cuisines: connection(pizza, { id: 'c2', name: 'Thai' }),
  neighborhoods: connection(carrollGardens),
};
const establishment = {
  id: 'r1',
  type: 'BAR',
  title: 'Lucali',
  slug: 'lucali',
  description: 'Candlelit pies.\nCash only.',
  streetAddress: '575 Henry St',
  city: 'Brooklyn',
  state: 'NY',
  postalCode: '11231',
  website: 'https://www.lucali.com/',
  coordinates: { latitude: 40.6818, longitude: -74.0003 },
  updatedAt: 1798516800000,
  cuisine: { id: 'c1' },
  neighborhood: { id: 'n1' },
};

describe('admin establishments', () => {
  acceptTestSession();

  it('lists establishments with their cuisine, neighborhood and address', async (t) => {
    const row = {
      ...establishment,
      cuisine: pizza,
      neighborhood: carrollGardens,
      address: '575 Henry St\nBrooklyn, NY 11231',
    };
    stubGraphQL(t, { EstablishmentsAdmin: { establishments: connection(row) } });
    const html = await (await get('/admin/establishment')).text();
    assert.match(html, /<a href="\/admin\/establishment\/r1">Lucali<\/a>/);
    assert.match(html, />Bar</);
    assert.match(html, />Pizza</);
    assert.match(html, />Carroll Gardens</);
    assert.match(html, /575 Henry St\nBrooklyn, NY 11231/);
    assert.match(html, /href="https:\/\/www\.lucali\.com\/"/);
  });

  it('lists only the bars when asked to', async (t) => {
    const operations = stubGraphQL(t, { EstablishmentsAdmin: { establishments: connection() } });
    const listed = () =>
      operations.findLast(({ operationName }) => operationName === 'EstablishmentsAdmin');
    await get('/admin/establishment?type=BAR');
    assert.equal(listed()?.variables.type, 'BAR');
    await get('/admin/establishment?type=CLUB');
    assert.equal('type' in listed()!.variables, false);
  });

  it('adds an establishment with the cuisine and neighborhood picked', async (t) => {
    const operations = stubGraphQL(t, {
      EstablishmentChoices: choices,
      CreateEstablishment: { createEstablishment: { id: 'r9' } },
    });
    const form = await (await get('/admin/establishment/add')).text();
    assert.match(form, /<option value="c2">Thai<\/option>/);
    assert.match(form, /<option value="n1">Carroll Gardens<\/option>/);
    assert.doesNotMatch(form, /name="slug"/);
    // It starts as a restaurant, and has to be one or the other
    assert.match(form, /name="type"[^>]*><option value="RESTAURANT" selected>Restaurant</);

    const response = await post(
      '/admin/establishment/add',
      'type=RESTAURANT&title=886&description=Taiwanese+American&cuisine=c2&neighborhood=&streetAddress=&city=&state=&postalCode=10003&website=' +
        '&coordinates%5Blatitude%5D=&coordinates%5Blongitude%5D='
    );
    assert.equal(
      response.headers.get('location'),
      'http://localhost/admin/establishment/r9?message=updated'
    );
    assert.deepEqual(operations.at(-1)?.variables.input, {
      type: 'RESTAURANT',
      // Digits, but text
      title: '886',
      description: 'Taiwanese American',
      cuisine: 'c2',
      neighborhood: null,
      streetAddress: null,
      city: null,
      state: null,
      postalCode: '10003',
      website: null,
    });
  });

  it('includes later pages of both pickers and selects their saved values', async (t) => {
    const firstPage = {
      cuisines: {
        edges: [{ cursor: 'last-cuisine', node: { id: 'c0', name: 'Italian' } }],
        pageInfo: { hasNextPage: true },
      },
      neighborhoods: {
        edges: [{ cursor: 'last-neighborhood', node: { id: 'n0', name: 'Astoria' } }],
        pageInfo: { hasNextPage: true },
      },
    };
    const operations = stubGraphQL(t, {
      EstablishmentChoices: firstPage,
      EstablishmentEdit: { ...firstPage, establishment },
      EstablishmentFormCuisines: { cuisines: connection(pizza) },
      EstablishmentFormNeighborhoods: { neighborhoods: connection(carrollGardens) },
    });
    const add = await (await get('/admin/establishment/add')).text();
    assert.match(add, /<option value="c1">Pizza<\/option>/);
    assert.match(add, /<option value="n1">Carroll Gardens<\/option>/);
    const edit = await (await get('/admin/establishment/r1')).text();
    assert.match(edit, /<option value="c0">Italian<\/option>/);
    assert.match(edit, /<option value="c1" selected>Pizza<\/option>/);
    assert.match(edit, /<option value="n1" selected>Carroll Gardens<\/option>/);
    for (const [name, cursor] of [
      ['EstablishmentFormCuisines', 'last-cuisine'],
      ['EstablishmentFormNeighborhoods', 'last-neighborhood'],
    ]) {
      const pages = operations.filter((op) => op.operationName === name);
      assert.deepEqual(
        pages.map((op) => op.variables.after),
        [cursor, cursor]
      );
    }
  });

  it('shows what was picked, and what was submitted when a save fails', async (t) => {
    const operations = stubGraphQL(t, {
      EstablishmentEdit: { ...choices, establishment },
      UpdateEstablishment: invalid('No.'),
    });
    const html = await (await get('/admin/establishment/r1')).text();
    assert.match(html, /<option value="c1" selected>Pizza<\/option>/);
    assert.match(html, /<option value="n1" selected>Carroll Gardens<\/option>/);
    assert.match(html, /name="streetAddress" value="575 Henry St"/);
    assert.match(
      html,
      /<textarea name="description"[^>]*>Candlelit pies\.\nCash only\.<\/textarea>/
    );
    assert.match(html, /<input type="url" name="website" value="https:\/\/www\.lucali\.com\/"/);

    // Coordinates that the form accepts, so that it's GraphQL that turns the save down
    const failed = await post(
      '/admin/establishment/r1',
      'title=Lucali&slug=lucali&cuisine=c2&streetAddress=1+Court+St' +
        '&coordinates%5Blatitude%5D=41&coordinates%5Blongitude%5D=-74.0003' +
        '&coordinates%5BsavedLatitude%5D=40.6818&coordinates%5BsavedLongitude%5D=-74.0003'
    );
    assert.equal(failed.status, 422);
    assert.deepEqual(
      operations.find((op) => op.operationName === 'UpdateEstablishment')?.variables.input
        .coordinates,
      { latitude: 41, longitude: -74.0003 }
    );
    const form = await failed.text();
    assert.match(form, /No\./);
    assert.match(form, /<option value="c2" selected>Thai<\/option>/);
    assert.match(form, /name="streetAddress" value="1 Court St"/);
    assert.match(form, /name="coordinates\[latitude\]" value="41"/);
    assert.match(form, /name="coordinates\[savedLatitude\]" value="40.6818"/);
  });

  it('sends the coordinates only when they were changed', async (t) => {
    const operations = stubGraphQL(t, {
      EstablishmentEdit: { ...choices, establishment },
      UpdateEstablishment: { updateEstablishment: { id: 'r1' } },
    });
    const html = await (await get('/admin/establishment/r1')).text();
    assert.match(html, /<input type="text" name="coordinates\[latitude\]" value="40.6818"/);
    assert.match(
      html,
      /<input type="hidden" name="coordinates\[savedLongitude\]" value="-74.0003"/
    );
    // Both boxes, then what they started with: a form that's updated in place keeps its order
    assert.deepEqual(
      [...html.matchAll(/name="coordinates\[(\w+)\]"/g)].map((match) => match[1]),
      ['latitude', 'longitude', 'savedLatitude', 'savedLongitude']
    );

    const save = async (latitude: string, longitude: string) => {
      const form = new URLSearchParams({
        title: 'Lucali',
        'coordinates[latitude]': latitude,
        'coordinates[longitude]': longitude,
        'coordinates[savedLatitude]': '40.6818',
        'coordinates[savedLongitude]': '-74.0003',
      });
      await post('/admin/establishment/r1', form.toString());
      return operations.findLast((op) => op.operationName === 'UpdateEstablishment')!.variables
        .input;
    };
    assert.equal('coordinates' in (await save('40.6818', '-74.0003')), false);
    assert.deepEqual((await save('40.7', '-74.0003')).coordinates, {
      latitude: 40.7,
      longitude: -74.0003,
    });
    // Emptying either has the address looked up again
    assert.deepEqual((await save('', '-74.0003')).coordinates, { latitude: null, longitude: null });
  });

  it('keeps an invalid coordinate when the other box is empty', async (t) => {
    const operations = stubGraphQL(t, { EstablishmentEdit: { ...choices, establishment } });
    for (const latitude of ['north', '90.1']) {
      const form = new URLSearchParams({
        title: 'Lucali',
        'coordinates[latitude]': latitude,
        'coordinates[longitude]': '',
        'coordinates[savedLatitude]': '40.6818',
        'coordinates[savedLongitude]': '-74.0003',
      });
      const response = await post('/admin/establishment/r1', form.toString());
      assert.equal(response.status, 422);
      const html = await response.text();
      assert.match(html, /Enter a latitude between -90 and 90\./);
      assert.ok(html.includes(`name="coordinates[latitude]" value="${latitude}"`));
    }
    assert.equal(
      operations.some((op) => op.operationName === 'UpdateEstablishment'),
      false
    );
  });

  it('asks for both coordinates when one is changed and the other emptied', async (t) => {
    const operations = stubGraphQL(t, { EstablishmentEdit: { ...choices, establishment } });
    const form = new URLSearchParams({
      title: 'Lucali',
      'coordinates[latitude]': '',
      'coordinates[longitude]': '-74.1',
      'coordinates[savedLatitude]': '40.6818',
      'coordinates[savedLongitude]': '-74.0003',
    });
    const response = await post('/admin/establishment/r1', form.toString());
    assert.equal(response.status, 422);
    const html = await response.text();
    assert.match(html, /Enter both latitude and longitude\./);
    assert.match(html, /name="coordinates\[longitude\]" value="-74\.1"/);
    assert.match(html, /name="coordinates\[savedLongitude\]" value="-74\.0003"/);
    assert.equal(
      operations.some((op) => op.operationName === 'UpdateEstablishment'),
      false
    );
  });

  it('rejects half-entered coordinates on an establishment without saved ones', async (t) => {
    const operations = stubGraphQL(t, {
      EstablishmentChoices: choices,
      CreateEstablishment: { createEstablishment: { id: 'r2' } },
    });
    const response = await post(
      '/admin/establishment/add',
      'type=RESTAURANT&title=886&coordinates%5Blatitude%5D=40.7&coordinates%5Blongitude%5D='
    );
    assert.equal(response.status, 422);
    assert.equal(
      operations.some((op) => op.operationName === 'CreateEstablishment'),
      false
    );
    const html = await response.text();
    assert.match(html, /Enter both latitude and longitude\./);
    assert.match(html, /name="coordinates\[latitude\]" value="40\.7"/);
  });

  it("answers 404 for an establishment that doesn't exist", async (t) => {
    stubGraphQL(t, { EstablishmentEdit: { ...choices, establishment: null } });
    assert.equal((await get('/admin/establishment/nowhere')).status, 404);
  });

  it('lists, adds and edits cuisines and neighborhoods under the establishments', async (t) => {
    const operations = stubGraphQL(t, {
      CuisinesAdmin: { cuisines: connection(pizza) },
      CuisineEdit: { cuisine: pizza },
      CreateCuisine: { createCuisine: { id: 'c9' } },
      NeighborhoodsAdmin: { neighborhoods: connection(carrollGardens) },
      NeighborhoodEdit: { neighborhood: carrollGardens },
      UpdateNeighborhood: { updateNeighborhood: { id: 'n1' } },
    });
    const text = async (path: string) => (await get(path)).text();
    assert.match(
      await text('/admin/establishment/cuisine'),
      /<a href="\/admin\/establishment\/cuisine\/c1">Pizza<\/a>/
    );
    assert.match(await text('/admin/establishment/cuisine/c1'), /name="slug" value="pizza"/);
    assert.match(
      await text('/admin/establishment/neighborhood'),
      /<a href="\/admin\/establishment\/neighborhood\/n1">Carroll Gardens<\/a>/
    );
    assert.match(
      await text('/admin/establishment/neighborhood/n1'),
      /name="name" value="Carroll Gardens"/
    );

    const added = await post('/admin/establishment/cuisine/add', 'name=Ramen');
    assert.equal(
      added.headers.get('location'),
      'http://localhost/admin/establishment/cuisine/c9?message=updated'
    );
    await post('/admin/establishment/neighborhood/n1', 'name=Gowanus&slug=gowanus');
    assert.deepEqual(operations.at(-1), {
      operationName: 'UpdateNeighborhood',
      variables: { id: 'n1', input: { name: 'Gowanus', slug: 'gowanus' } },
    });
  });

  it("says a cuisine that's in use can't be deleted, and what to do first", async (t) => {
    stubGraphQL(t, {
      DeleteCuisine: invalid("A cuisine that a restaurant or bar has can't be deleted."),
      CuisinesAdmin: { cuisines: connection(pizza) },
    });
    const response = await post('/admin/establishment/cuisine', 'intent=delete&ids=c1');
    const location = new URL(response.headers.get('location') ?? '');
    const html = await (await get(location.pathname + location.search)).text();
    assert.match(
      html,
      /Couldn't delete the cuisine: a restaurant or bar has it\. Pick another cuisine, or clear it, there first\./
    );
  });
});
