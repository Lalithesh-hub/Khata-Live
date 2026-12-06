-- Add optional shop logo path to shop_settings for thermal receipts
ALTER TABLE shop_settings ADD COLUMN logo_url TEXT;
