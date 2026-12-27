import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readProduct, validCode } from './foodBarcode';

const product = {
  code: '0123456789012', product_name: 'Sample', product_quantity_unit: 'ml',
  nutriments: { 'energy-kcal_100g': 50, proteins_100g: 1, carbohydrates_100g: 7, fat_100g: 0 },
};

it('requires a full GTIN with a valid check digit and no unrelated characters', () => {
  assert.ok(validCode('123456789012'));
  for (const invalid of ['123456789011', '123456789', '00000000', ' 123456789012']) assert.ok(!validCode(invalid));
});

it('allows zero-padded UPC results, preserving missing fibre and confirmed zero fat', () => {
  const result = readProduct('123456789012', product);
  assert.equal(result.fibre, undefined);
  assert.equal(result.fats, 0);
  assert.equal(result.serving, '100 ml');
});

it('rejects another valid barcode and partial or invalid labels', () => {
  assert.throws(() => readProduct('12345670', product), /exact/);
  for (const protein of [undefined, -1, Infinity]) {
    assert.throws(() => readProduct(product.code, {
      ...product, nutriments:{ ...product.nutriments, proteins_100g: protein }
    }), /Incomplete/);
  }
});
