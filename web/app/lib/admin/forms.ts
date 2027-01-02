import type { DocumentNode } from 'graphql';

import { attempt, type GraphQLClient, type Variables } from '#/lib/graphql.ts';

// The admin's data functions take a GraphQL client instead of a request, so they don't depend on
// a framework
export type { GraphQLClient };

/** A nested map of raw strings as submitted in FormData. */
type SubmittedValue = string | SubmittedValue[] | SubmittedValues;
interface SubmittedValues {
  [key: string]: SubmittedValue | undefined;
}

/** A parsed form payload ready to pass as GraphQL input variables. */
export type ParsedForm = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
}

function isBoolean(value: unknown): value is 'true' | 'false' {
  return value === 'false' || value === 'true';
}

function parseValue(value: unknown): unknown {
  if (value === undefined || value === '') {
    return null;
  }
  if (isBoolean(value)) {
    return value === 'true';
  }
  if (Array.isArray(value)) {
    // Object.values skips an array's holes, as from crops[0] and crops[2] without crops[1]
    return Object.values(value).map(parseValue);
  }
  if (isRecord(value)) {
    return parseObject(value);
  }
  if (isNumber(value)) {
    return Number(value);
  }
  return value;
}

function parseObject(obj: Record<string, unknown>, textFields?: string[]): ParsedForm {
  const result: ParsedForm = {};
  for (const [key, raw] of Object.entries(obj)) {
    if (textFields?.includes(key)) {
      result[key] = raw === '' ? null : raw;
      continue;
    }

    const val = parseValue(raw);
    if (val !== null) {
      result[key] = val;
    }
  }
  return result;
}

// What a data function returns when the page should go somewhere else. The route turns it
// into a redirect response.
export interface RedirectResult {
  redirectTo: string;
}

export const isRedirect = (result: unknown): result is RedirectResult =>
  typeof result === 'object' && result !== null && 'redirectTo' in result;

/**
 * What submitForm returns when a save failed. The route renders the form's page again with what
 * was submitted, so nothing typed is lost.
 */
export interface SaveFailure {
  /** The form's fields as they were submitted: nested as their names say, and still strings. */
  values: SubmittedValues;
  /** What GraphQL said was wrong with them, when that's why it failed. */
  reason?: string;
  /** The page's status: 422 for input GraphQL turned down, 502 when GraphQL itself failed. */
  status: number;
}

interface ParseFormOptions {
  /**
   * The form's text fields. What's typed in one stays a string, so a name of "311" isn't sent as
   * a number, and one that was emptied is null, which clears what was saved.
   */
  textFields?: string[];
}

// A field's name as the keys it nests under: crops[0][width] is crops, 0, width
function fieldPath(name: string) {
  const match = /^([^[\]]+)((?:\[[^[\]]*\])*)$/.exec(name);
  if (!match) {
    return [name];
  }
  return [match[1], ...Array.from(match[2].matchAll(/\[([^[\]]*)\]/g), (key) => key[1])];
}

// Keys that would reach an object's prototype instead of setting a field
const unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);

type NestContainer = SubmittedValues | SubmittedValue[];

function readSlot(container: NestContainer, key: string): SubmittedValue | undefined {
  if (Array.isArray(container)) {
    return container[Number(key)];
  }
  return Object.hasOwn(container, key) ? container[key] : undefined;
}

function writeSlot(container: NestContainer, key: string, value: SubmittedValue): void {
  if (Array.isArray(container)) {
    container[Number(key)] = value;
  } else {
    container[key] = value;
  }
}

/**
 * The admin forms name nested fields like crops[0][width] and coordinates[latitude], which
 * FormData leaves flat. This puts them back together: a number in brackets indexes an array, []
 * adds to one, and a name given more than once, like a multiple select's, collects its values in
 * an array. Uploaded files are left out.
 */
function nestFields(formData: FormData): SubmittedValues {
  const fields: SubmittedValues = {};
  for (const [name, value] of formData) {
    const path = fieldPath(name);
    if (typeof value !== 'string' || path.some((key) => unsafeKeys.has(key))) {
      continue;
    }
    let parent: NestContainer = fields;
    path.forEach((key, i) => {
      const last = i === path.length - 1;
      if (key === '' && Array.isArray(parent)) {
        if (last) {
          parent.push(value);
        } else {
          const next: NestContainer = /^\d*$/.test(path[i + 1]) ? [] : {};
          parent.push(next);
          parent = next;
        }
      } else if (last) {
        const current = readSlot(parent, key);
        writeSlot(
          parent,
          key,
          current === undefined
            ? value
            : Array.isArray(current)
              ? [...current, value]
              : [current, value]
        );
      } else {
        const existing = readSlot(parent, key);
        if (typeof existing === 'object' && existing !== null) {
          parent = existing;
        } else {
          const next: NestContainer = /^\d*$/.test(path[i + 1]) ? [] : {};
          writeSlot(parent, key, next);
          parent = next;
        }
      }
    });
  }
  return fields;
}

// parseObject turns the other fields' values into numbers and booleans, since GraphQL rejects an
// `Int` sent as a string, and drops the ones left empty, such as a select nothing was chosen in
export function parseForm(formData: FormData, options?: ParseFormOptions): ParsedForm {
  return parseObject(nestFields(formData), options?.textFields);
}

interface SubmittedNode {
  format?: unknown;
  children?: SubmittedNode[];
}

// Lexical saves an element's alignment as a string ('' when unset), but the schema's `format` is
// the text format bitmask, and the site doesn't align blocks
function clearElementFormats(node: SubmittedNode) {
  if (!Array.isArray(node.children)) {
    return;
  }
  if (typeof node.format !== 'number') {
    node.format = 0;
  }
  node.children.forEach(clearElementFormats);
}

function parseEditorState(raw: unknown): { root: SubmittedNode } | null {
  if (typeof raw !== 'string') {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !isRecord(parsed.root)) {
    return null;
  }
  const root = parsed.root as SubmittedNode;
  clearElementFormats(root);
  return { ...parsed, root };
}

// A page shown again after a failed save reads the fields it was sent, which are strings, lists of
// them or groups of them, from SaveFailure's values with these

/** A field's text, unless it wasn't sent as a single value */
export function submittedText(value: SubmittedValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** The values of a field that can be sent more than once, such as a multiple select's */
export function submittedList(value: SubmittedValue | undefined): string[] {
  return [value ?? []].flat().filter((item): item is string => typeof item === 'string');
}

/** A group of fields, such as coordinates[latitude] and coordinates[longitude] */
export function submittedGroup(value: SubmittedValue | undefined): SubmittedValues | undefined {
  return typeof value === 'object' && !Array.isArray(value) ? value : undefined;
}

/**
 * Only send a pair the admin changed. Validate before treating an emptied box as a request
 * to clear a saved pair and look up the address again. A new number beside an empty box is half
 * of a pair, which is turned down and not taken for that request.
 */
export function changedCoordinates(input: ParsedForm) {
  if (!isRecord(input.coordinates)) return;
  const { latitude, longitude, savedLatitude, savedLongitude } = input.coordinates;
  if (latitude === savedLatitude && longitude === savedLongitude) {
    delete input.coordinates;
    return;
  }
  if (latitude !== undefined && (typeof latitude !== 'number' || Math.abs(latitude) > 90)) {
    return 'Enter a latitude between -90 and 90.';
  }
  if (longitude !== undefined && (typeof longitude !== 'number' || Math.abs(longitude) > 180)) {
    return 'Enter a longitude between -180 and 180.';
  }
  if (latitude === undefined || longitude === undefined) {
    const entered = (value: unknown, saved: unknown) => value !== undefined && value !== saved;
    if (entered(latitude, savedLatitude) || entered(longitude, savedLongitude)) {
      return 'Enter both latitude and longitude.';
    }
    input.coordinates = { latitude: null, longitude: null };
  } else {
    input.coordinates = { latitude, longitude };
  }
}

/** A post's submitted editor state, unless it doesn't parse: the editor can't open that */
export function submittedEditorState(value: SubmittedValue | undefined): string | undefined {
  return typeof value === 'string' && parseEditorState(value) ? value : undefined;
}

// A submitted form, and the page it was submitted on, which the redirect comes back to
export interface FormArgs {
  gql: GraphQLClient;
  formData: FormData;
  url: URL;
}

interface SubmitFormArgs extends FormArgs, ParseFormOptions {
  mutation: DocumentNode;
  // Merged under the form's fields; `input` holds defaults for fields a form can leave out, as
  // it does an unchecked box
  variables?: Variables & { input?: Variables };
  // On an add page, the mutation field holding the new item's ID, so the redirect goes to its
  // edit page
  createMutation?: string;
  // Changes the form's parsed fields before they're sent, for what a form means by them that
  // parsing can't know, such as a venue's coordinates being a pair
  prepare?: (input: ParsedForm) => void | string;
}

// One-shot flash parameters set by admin redirects; a fresh redirect clears any earlier ones
export const flashParams = [
  'added',
  'artistsCreated',
  'deleted',
  'deleteFailed',
  'deleteRefused',
  'imported',
  'importFailed',
  'message',
  'removed',
  'venuesCreated',
];

export function clearFlashParams(url: URL) {
  for (const param of flashParams) {
    url.searchParams.delete(param);
  }
}

// Saves an add or edit form, then comes back to the form's page with ?message=updated. When the
// mutation doesn't succeed, it returns what the page needs to show the form again.
export async function submitForm({
  gql,
  formData,
  url,
  mutation,
  variables,
  createMutation,
  textFields,
  prepare,
}: SubmitFormArgs): Promise<RedirectResult | SaveFailure> {
  const input = parseForm(formData, { textFields });
  if (input.editorState !== undefined) {
    const editorState = parseEditorState(input.editorState);
    if (!editorState) {
      return { values: nestFields(formData), status: 422, reason: 'Invalid editor state' };
    }
    input.editorState = editorState;
  }
  const reason = prepare?.(input);
  if (reason) return { values: nestFields(formData), status: 422, reason };

  const mergedVariables = { ...variables, input: { ...variables?.input, ...input } };
  // A mutation fails when GraphQL turns its input down, or can't be reached
  const { data, error } = await attempt(
    gql.mutate<Record<string, { id: string } | null>>(mutation, mergedVariables)
  );
  const saved = data && (createMutation ? data[createMutation] : Object.values(data)[0]);
  if (!saved) {
    return {
      values: nestFields(formData),
      reason: error?.invalid,
      status: error && error.invalid === undefined ? 502 : 422,
    };
  }
  const redirectUrl = new URL(url);
  if (createMutation) {
    redirectUrl.pathname = redirectUrl.pathname.replace('/add', `/${saved.id}`);
  }
  clearFlashParams(redirectUrl);
  redirectUrl.searchParams.set('message', 'updated');

  return { redirectTo: redirectUrl.toString() };
}

// A list row's box, which saves one of the row's fields as soon as it changes
export interface FlagArgs {
  gql: GraphQLClient;
  formData: FormData;
  /** The field it saves, which it posted as the intent, such as `excludeFromSearch`. */
  flag: string;
}

/**
 * Saves a list row's box with `mutation`, an update that takes the row's ID and an input.
 * Resolves to whether it saved.
 */
export async function saveFlag({
  gql,
  formData,
  flag,
  mutation,
}: FlagArgs & { mutation: DocumentNode }) {
  const { data } = await attempt(
    gql.mutate<Record<string, unknown>>(mutation, {
      id: formData.get('id'),
      input: { [flag]: formData.get(flag) === 'true' },
    })
  );
  return Boolean(data && Object.values(data)[0]);
}

interface DeleteSelectedArgs extends FormArgs {
  mutation: DocumentNode;
}

// Deletes the list rows checked in a list page's form, then comes back to the list with
// ?deleted=<count>, or when the mutation didn't succeed, ?deleteRefused=<count> for one GraphQL
// turned down for a reason the list can say, such as a venue's shows, or ?deleteFailed=<count>
export async function deleteSelected({
  gql,
  formData,
  url,
  mutation,
}: DeleteSelectedArgs): Promise<RedirectResult> {
  const ids = formData.getAll('ids');
  const redirectUrl = new URL(url);
  clearFlashParams(redirectUrl);
  if (ids.length > 0) {
    // The remove mutations return true on success, and fail without an admin session
    const { data, error } = await attempt(gql.mutate<Record<string, unknown>>(mutation, { ids }));
    if (!data || !Object.values(data).includes(true)) {
      const param = error?.invalid === undefined ? 'deleteFailed' : 'deleteRefused';
      redirectUrl.searchParams.set(param, ids.length.toString());
      return { redirectTo: redirectUrl.toString() };
    }
  }
  redirectUrl.searchParams.set('deleted', ids.length.toString());
  return { redirectTo: redirectUrl.toString() };
}
