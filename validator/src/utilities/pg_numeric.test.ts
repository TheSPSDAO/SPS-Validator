import { roundPgNumeric } from './pg_numeric';

test.each([
    ['-1.2345', 14, 3, '-1.235'],
    ['-0.0004', 14, 3, '0'],
    ['999.5', 3, 0, undefined],
    ['-999.5', 3, 0, undefined],
    ['12345678901234567890.125', 22, 2, '12345678901234567890.13'],
    ['-1250', 2, -2, '-1300'],
    ['0.000994', 2, 5, '0.00099'],
    ['0.000995', 2, 5, undefined],
] as const)('rounds %s to numeric(%i,%i)', (value, precision, scale, expected) => {
    expect(roundPgNumeric(value, precision, scale)?.toFixed()).toBe(expected);
});

test('rejects invalid column declarations', () => {
    expect(() => roundPgNumeric('1', 0, 0)).toThrow(RangeError);
    expect(() => roundPgNumeric('1', 10, 1.5)).toThrow(RangeError);
});
