-- Feature 2: post property (SRS module M4)

CREATE TABLE properties (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id            uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,

  -- What is being listed
  listing_for         text NOT NULL CHECK (listing_for IN ('sale', 'rent')),
  category            text NOT NULL CHECK (category IN ('residential', 'commercial', 'land', 'industrial', 'pg')),
  sub_type            text NOT NULL,
  title               text NOT NULL,
  description         text,

  -- Where it is
  country             text NOT NULL DEFAULT 'India',
  pincode             text NOT NULL,
  state               text,
  district            text,
  city                text,
  locality            text,
  neighbourhood       text,
  project_name        text,
  builder_name        text,
  society_name        text,
  tower_block         text,
  floor_number        text,
  total_floors        text,
  rera_id             text,

  -- Configuration (the fields people filter by)
  bedrooms            text,
  bathrooms           text,
  balconies           text,
  furnishing          text,
  facing              text,
  possession          text,
  ownership_type      text,
  construction_status text,
  posted_by           text,
  sale_type           text,
  amenities           text[] NOT NULL DEFAULT '{}',

  -- Price and size
  price_value         numeric(14, 2) NOT NULL,      -- as typed, e.g. 85
  price_unit          text NOT NULL,                -- Thousand, Lakh, Crore
  price_amount        numeric(16, 2) NOT NULL,      -- in rupees, e.g. 8500000 (used for sorting and filters)
  price_negotiable    boolean NOT NULL DEFAULT false,
  security_deposit    text,
  super_area          numeric(14, 2),
  built_up_area       numeric(14, 2),
  area_unit           text NOT NULL DEFAULT 'sq.ft',

  -- Everything else from the form (parking, maintenance, land and industrial details...)
  details             jsonb NOT NULL DEFAULT '{}',

  -- Contact shown to buyers
  contact_name        text,
  contact_phone       text,
  contact_email       text,
  contact_time        text,

  -- Life cycle
  status              text NOT NULL DEFAULT 'in_review'
                      CHECK (status IN ('draft', 'in_review', 'live', 'rejected', 'sold', 'rented', 'expired')),
  rejection_reason    text,
  views               integer NOT NULL DEFAULT 0,
  published_at        timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX properties_owner_idx ON properties (owner_id, created_at DESC);
CREATE INDEX properties_status_idx ON properties (status);
CREATE INDEX properties_search_idx ON properties (status, listing_for, category, city);

CREATE TABLE property_images (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  category    text NOT NULL DEFAULT 'other',  -- bedroom, bathroom, livingRoom, kitchen, balcony, parking, other
  url         text NOT NULL,                  -- e.g. /uploads/properties/<property id>/<file>.jpg
  sort_order  integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX property_images_property_idx ON property_images (property_id, sort_order);
