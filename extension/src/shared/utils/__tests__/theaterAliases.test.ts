import { describe, expect, it } from 'vitest';
import { resolveFavoriteTheaterIds, resolveTheaterId } from '../theaterAliases';
// @ts-expect-error ESM JS script without .d.ts
import { isSamePhysicalTheater, updateAliases } from '../../../../scripts/generate_theaters_from_sitemaps.js';

describe('theaterAliases', () => {
  it('resolves known rebrand aliases and passes unknown IDs through unchanged', () => {
    const aliases = {
      'amc-classic-south-hills-village-10': 'amc-south-hills-village-10',
    };
    expect(resolveTheaterId('amc-classic-south-hills-village-10', aliases)).toBe(
      'amc-south-hills-village-10'
    );
    expect(resolveTheaterId('amc-empire-25')).toBe('amc-empire-25');
  });

  it('follows chained aliases and guards against cycles', () => {
    const aliases = {
      'old-a': 'old-b',
      'old-b': 'new-c',
      'cycle-1': 'cycle-2',
      'cycle-2': 'cycle-1',
    };

    expect(resolveTheaterId('old-a', aliases)).toBe('new-c');
    expect(resolveTheaterId('cycle-1', aliases)).toBe('cycle-1');
  });

  it('resolves and deduplicates favorite theater IDs while preserving order', () => {
    const aliases = {
      'amc-classic-south-hills-village-10': 'amc-south-hills-village-10',
    };

    expect(
      resolveFavoriteTheaterIds(
        ['amc-empire-25', 'amc-classic-south-hills-village-10', 'amc-south-hills-village-10'],
        aliases
      )
    ).toEqual(['amc-empire-25', 'amc-south-hills-village-10']);
  });
});

describe('sync script alias detection', () => {
  const oldTheater = {
    id: 'amc-classic-south-hills-village-10',
    name: 'AMC CLASSIC South Hills Village 10',
    address: '700 Ft. Couch Rd S. Hills',
    city: 'Pittsburgh',
    state: 'Pennsylvania',
    state_code: 'PA',
    postal_code: '15241',
    latitude: '40.343244',
    longitude: '-80.054246',
  };

  const newTheater = {
    id: 'amc-south-hills-village-10',
    name: 'AMC South Hills Village 10',
    address: '700 Ft. Couch Rd S. Hills',
    city: 'Pittsburgh',
    state: 'Pennsylvania',
    state_code: 'PA',
    postal_code: '15241',
    latitude: '40.343244',
    longitude: '-80.054246',
  };

  it('matches same physical theater by address or coordinates within the same state', () => {
    expect(isSamePhysicalTheater(oldTheater, newTheater)).toBe(true);
    expect(isSamePhysicalTheater(oldTheater, { ...newTheater, state_code: 'OH' })).toBe(false);
    expect(
      isSamePhysicalTheater(oldTheater, {
        ...newTheater,
        address: '123 Other St',
        latitude: '41.000000',
        longitude: '-81.000000',
      })
    ).toBe(false);
    expect(
      isSamePhysicalTheater(
        { ...oldTheater, address: '', latitude: '', longitude: '' },
        { ...newTheater, address: '', latitude: undefined, longitude: undefined }
      )
    ).toBe(false);
  });

  it('skips ambiguous 2-to-1 and 1-to-2 physical matches', () => {
    const existingById = new Map([
      ['old-1', oldTheater],
      ['old-2', { ...oldTheater, id: 'old-2' }],
    ]);
    const records2to1 = [newTheater];
    expect(updateAliases({}, existingById, records2to1).newAliases).toEqual([]);

    const singleOld = new Map([['old-1', oldTheater]]);
    const records1to2 = [newTheater, { ...newTheater, id: 'new-2' }];
    expect(updateAliases({}, singleOld, records1to2).newAliases).toEqual([]);
  });

  it('records new aliases, flattens chains, and removes reverted active IDs', () => {
    const existingById = new Map([[oldTheater.id, oldTheater]]);
    const existingAliases = {
      'very-old-south-hills': oldTheater.id,
      'reverted-theater': 'some-other-id',
    };
    const records = [
      newTheater,
      { ...oldTheater, id: 'reverted-theater', address: '999 Main St', latitude: '42.0', longitude: '-75.0' },
    ];

    const { sortedAliases, newAliases } = updateAliases(existingAliases, existingById, records);

    expect(newAliases).toEqual([
      { from: 'amc-classic-south-hills-village-10', to: 'amc-south-hills-village-10' },
    ]);
    expect(sortedAliases).toEqual({
      'amc-classic-south-hills-village-10': 'amc-south-hills-village-10',
      'very-old-south-hills': 'amc-south-hills-village-10',
    });
  });
});
