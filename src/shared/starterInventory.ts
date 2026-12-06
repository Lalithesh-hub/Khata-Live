import type { ShopCategory } from './types.ts';

export interface StarterItemTemplate {
  key: string;
  nameEn: string;
  nameTa: string;
  unit: string;
}

export const STARTER_INVENTORY: Record<ShopCategory, StarterItemTemplate[]> = {
  grocery: [
    { key: 'ponni_rice', nameEn: 'Ponni Rice', nameTa: 'பொன்னி அரிசி', unit: 'kg' },
    { key: 'toor_dal', nameEn: 'Toor Dal', nameTa: 'துவரம் பருப்பு', unit: 'kg' },
    { key: 'gingelly_oil', nameEn: 'Gingelly Oil', nameTa: 'நல்லெண்ணெய்', unit: 'L' },
    { key: 'sugar', nameEn: 'Sugar', nameTa: 'சர்க்கரை', unit: 'kg' },
    { key: 'milk_pkt', nameEn: 'Milk Packet', nameTa: 'பால் பாக்கெட்', unit: 'pkt' },
    { key: 'coffee_powder', nameEn: 'Filter Coffee Powder', nameTa: 'காபி தூள்', unit: 'pkt' },
  ],
  tailoring: [
    { key: 'blouse_stitch', nameEn: 'Blouse Stitching', nameTa: 'ரவிக்கை தையல்', unit: 'pc' },
    { key: 'salwar_suit', nameEn: 'Salwar Suit', nameTa: 'சல்வார் சூட்', unit: 'set' },
    { key: 'pant_alter', nameEn: 'Pant Alteration', nameTa: 'பேண்ட் ஆல்டரேஷன்', unit: 'pc' },
    { key: 'cotton_lining', nameEn: 'Cotton Lining', nameTa: 'காட்டன் லைனிங்', unit: 'm' },
    { key: 'zip_hook', nameEn: 'Zip & Hook Set', nameTa: 'ஜிப் & ஹூக்', unit: 'pc' },
  ],
  hardware: [
    { key: 'pvc_pipe', nameEn: 'PVC Pipe 1"', nameTa: 'பிவிசி பைப் 1"', unit: 'ft' },
    { key: 'cement_bag', nameEn: 'Cement Bag', nameTa: 'சிமெண்ட் மூட்டை', unit: 'bag' },
    { key: 'wall_primer', nameEn: 'Wall Primer', nameTa: 'வால் பிரைமர்', unit: 'L' },
    { key: 'brass_hinge', nameEn: 'Brass Hinge', nameTa: 'பித்தளை கீல்', unit: 'pc' },
    { key: 'led_bulb', nameEn: 'LED Bulb 9W', nameTa: 'எல்இடி பல்ப் 9W', unit: 'pc' },
  ],
  pharmacy: [
    { key: 'paracetamol', nameEn: 'Paracetamol 500mg', nameTa: 'பாராசிட்டமால் 500mg', unit: 'strip' },
    { key: 'cough_syrup', nameEn: 'Cough Syrup', nameTa: 'இருமல் மருந்து', unit: 'btl' },
    { key: 'antiseptic', nameEn: 'Antiseptic Liquid', nameTa: 'ஆன்டிசெப்டிக் திரவம்', unit: 'btl' },
    { key: 'bandage_roll', nameEn: 'Bandage Roll', nameTa: 'பேண்டேஜ் ரோல்', unit: 'pc' },
    { key: 'ors_sachet', nameEn: 'ORS Sachet', nameTa: 'ஓஆர்எஸ் பாக்கெட்', unit: 'pkt' },
  ],
  other: [
    { key: 'standard_item', nameEn: 'General Item', nameTa: 'பொது பொருள்', unit: 'pc' },
    { key: 'service_charge', nameEn: 'Service Charge', nameTa: 'சேவை கட்டணம்', unit: 'svc' },
    { key: 'packing_pack', nameEn: 'Packing Material', nameTa: 'பேக்கிங் பொருள்', unit: 'pkt' },
    { key: 'custom_order', nameEn: 'Custom Order', nameTa: 'தனிப்பயன் ஆர்டர்', unit: 'pc' },
  ],
};
