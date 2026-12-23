-- Reference-lab partner (GD Labs) for the home page, for databases seeded before it existed.
-- A fresh database gets it from seed.sql instead (this runs first and finds no settings row).
-- Hide it in Admin → Settings → Partner lab, or remove the key to drop the section.
update public.settings
set data = data || jsonb_build_object('partner', '{
  "show": true,
  "name": "GD Labs",
  "legal": "General Diagnostics International Pvt. Ltd.",
  "url": "https://gd-lab.com/",
  "blurb": "Tests that need advanced equipment are sent to GD Labs, a national reference laboratory headquartered in Navi Mumbai. Your sample is collected here, by us, and your report comes back to your account as usual.",
  "stats": [
    {
      "value": "1.5 Million+",
      "label": "patients a year"
    },
    {
      "value": "1,500+",
      "label": "tests on the menu"
    },
    {
      "value": "2,500+",
      "label": "collection centres"
    },
    {
      "value": "800+",
      "label": "hospitals served"
    }
  ],
  "accreditations": [
    {
      "name": "NABL",
      "body": "National Accreditation Board for Testing and Calibration Laboratories, India"
    },
    {
      "name": "CAP",
      "body": "College of American Pathologists, USA"
    },
    {
      "name": "CDC",
      "body": "Centers for Disease Control and Prevention, Atlanta, USA"
    },
    {
      "name": "ERNDIM",
      "body": "European quality scheme for metabolic disorder testing, UK"
    },
    {
      "name": "PMF",
      "body": "Preventive Medicine Foundation, Taiwan"
    }
  ],
  "highlights": [
    "Labs run 24 × 7, all year round",
    "UTICA quality-control technology on every run",
    "35+ labs in India and 5 abroad on one lab system"
  ]
}'::jsonb)
where id = 1 and not (data ? 'partner');
