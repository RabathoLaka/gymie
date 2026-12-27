// A GTIN can be zero-padded by a scanner or a product database.
export function validCode(input:string) {
  if (!/^(?:\d{8}|\d{12,14})$/.test(input) || /^0+$/.test(input)) return false;
  const sum = Array.from(input).reverse().reduce((n,x,i)=> n+Number(x)*(i%2?3:1),0);
  return sum%10===0;
}
export function readProduct(code:string, product:any){
  if (!validCode(code) || !validCode(String(product?.code)) || String(product.code).padStart(14,'0') !== code.padStart(14,'0'))
    throw Error('No exact barcode match. Search by name or enter the label.');
  const values = product.nutriments;
  const [calories,protein,carbs,fats,fibre] = ['energy-kcal','proteins','carbohydrates','fat','fiber'].map(k => {
    const n = values?.[k+'_100g'];
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined;
  });
  if (!product.product_name || calories==null||protein==null||carbs==null||fats==null)
    throw Error('Incomplete label. Enter the nutrient values from the pack.');
  return { name:String(product.product_name).slice(0,150), source:'Open Food Facts · '+String(product.brands||'').slice(0,80),
    serving: product.product_quantity_unit === 'ml' ? '100 ml' : '100 g', quantity:1,
    calories,protein,carbs,fats,fibre,barcode:code };
}
