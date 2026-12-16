-- Default cost categories (Bangla). Runs once; existing names are kept.
INSERT INTO production_cost_categories (name) VALUES
  ('বীজ / স্পন'), ('কাঁচামাল'), ('শ্রমিক মজুরি'), ('বিদ্যুৎ ও পানি'), ('প্যাকেজিং'), ('পরিবহন'), ('অন্যান্য উৎপাদন খরচ')
ON CONFLICT (name) DO NOTHING;

INSERT INTO expense_categories (name) VALUES
  ('দোকান / অফিস ভাড়া'), ('বেতন'), ('বিজ্ঞাপন ও মার্কেটিং'), ('কুরিয়ার ও ডেলিভারি'), ('ইন্টারনেট ও মোবাইল'), ('অন্যান্য খরচ')
ON CONFLICT (name) DO NOTHING;
