-- Adds the shop's material list: tanks, pipes, fittings, taps, bulbs, electrical and sanitary items.
-- Run in Supabase > SQL Editor after setup.sql. Safe to run again: items with an existing SKU are skipped.
-- Price, cost and stock are all 0. Set prices in Inventory and add stock through Purchases before billing.
begin;

insert into categories (name)
select n from (values ('Water Tanks'), ('Pipes & Fittings'), ('Plumbing Materials'), ('Sanitary Materials'), ('Lights & LED'),
  ('Wires & Cables'), ('Switches & Sockets'), ('Electrical Items'), ('Electrical Accessories'), ('Pumps & Motors'), ('Tools & Hardware')) v(n)
on conflict do nothing;

with sizes(size, code, n) as (values
  ('1/2"', '050', 1), ('3/4"', '075', 2), ('1"', '100', 3), ('1-1/4"', '125', 4), ('1-1/2"', '150', 5), ('2"', '200', 6),
  ('3"', '300', 7), ('4"', '400', 8), ('6"', '600', 9), ('8"', '800', 10)),
items(sku, name, category, unit) as (
  -- Pipes and fittings, one per size
  select 'PVC-PIPE-' || code, 'PVC Pipe ' || size, 'Pipes & Fittings', 'length' from sizes
  union all select 'PVC-ELB-' || code, 'PVC Elbow ' || size, 'Pipes & Fittings', 'piece' from sizes
  union all select 'PVC-TEE-' || code, 'PVC Tee ' || size, 'Pipes & Fittings', 'piece' from sizes
  union all select 'PVC-CPL-' || code, 'PVC Coupler ' || size, 'Pipes & Fittings', 'piece' from sizes
  union all select 'PVC-CAP-' || code, 'PVC End Cap ' || size, 'Pipes & Fittings', 'piece' from sizes
  union all select 'PVC-BV-' || code, 'PVC Ball Valve ' || size, 'Plumbing Materials', 'piece' from sizes where n <= 8
  union all
  select * from (values
    -- Water tanks
    ('TANK-300', 'Water Tank 300 L', 'Water Tanks', 'piece'),
    ('TANK-500', 'Water Tank 500 L', 'Water Tanks', 'piece'),
    ('TANK-750', 'Water Tank 750 L', 'Water Tanks', 'piece'),
    ('TANK-1000', 'Water Tank 1000 L', 'Water Tanks', 'piece'),
    ('TANK-2000', 'Water Tank 2000 L', 'Water Tanks', 'piece'),
    -- Taps, hoses and plumbing
    ('TAP-HOSE-050', 'Hose Tap 1/2"', 'Plumbing Materials', 'piece'),
    ('TAP-HOSE-075', 'Hose Tap 3/4"', 'Plumbing Materials', 'piece'),
    ('HOSE-050', 'Hose Pipe 1/2"', 'Plumbing Materials', 'meter'),
    ('HOSE-075', 'Hose Pipe 3/4"', 'Plumbing Materials', 'meter'),
    ('HOSE-100', 'Hose Pipe 1"', 'Plumbing Materials', 'meter'),
    ('PL-HCLAMP', 'Hose Clamp', 'Plumbing Materials', 'piece'),
    ('PL-TEFLON', 'Teflon Tape', 'Plumbing Materials', 'piece'),
    ('PL-SOLV', 'PVC Solvent Cement', 'Plumbing Materials', 'piece'),
    ('PL-FLOATV', 'Float Valve', 'Plumbing Materials', 'piece'),
    ('PL-NRV', 'Non-Return Valve', 'Plumbing Materials', 'piece'),
    ('PL-CONN', 'Connection Hose', 'Plumbing Materials', 'piece'),
    ('PL-PCLAMP', 'Pipe Clamp', 'Plumbing Materials', 'packet'),
    -- Sanitary
    ('SAN-WC-IND', 'Indian Water Closet', 'Sanitary Materials', 'piece'),
    ('SAN-WC-WEST', 'Western Water Closet', 'Sanitary Materials', 'set'),
    ('SAN-BASIN', 'Wash Basin', 'Sanitary Materials', 'piece'),
    ('SAN-SINK', 'Kitchen Sink', 'Sanitary Materials', 'piece'),
    ('SAN-FLUSH', 'Flush Tank', 'Sanitary Materials', 'piece'),
    ('SAN-SEAT', 'Toilet Seat Cover', 'Sanitary Materials', 'piece'),
    ('SAN-PILLAR', 'Pillar Cock', 'Sanitary Materials', 'piece'),
    ('SAN-BIB', 'Bib Cock', 'Sanitary Materials', 'piece'),
    ('SAN-ANGLE', 'Angle Cock', 'Sanitary Materials', 'piece'),
    ('SAN-SHOWER', 'Shower Head', 'Sanitary Materials', 'piece'),
    ('SAN-HFAUCET', 'Health Faucet', 'Sanitary Materials', 'set'),
    ('SAN-WASTE', 'Waste Coupling', 'Sanitary Materials', 'piece'),
    ('SAN-BOTTLE', 'Bottle Trap', 'Sanitary Materials', 'piece'),
    ('SAN-DRAIN', 'Floor Drain', 'Sanitary Materials', 'piece'),
    ('SAN-MIRROR', 'Bathroom Mirror', 'Sanitary Materials', 'piece'),
    ('SAN-TOWEL', 'Towel Rod', 'Sanitary Materials', 'piece'),
    -- Bulbs and lights
    ('LED-B05', 'LED Bulb 5 W', 'Lights & LED', 'piece'),
    ('LED-B09', 'LED Bulb 9 W', 'Lights & LED', 'piece'),
    ('LED-B12', 'LED Bulb 12 W', 'Lights & LED', 'piece'),
    ('LED-B18', 'LED Bulb 18 W', 'Lights & LED', 'piece'),
    ('LED-T10', 'LED Tube Light 2 ft 10 W', 'Lights & LED', 'piece'),
    ('LED-T20', 'LED Tube Light 4 ft 20 W', 'Lights & LED', 'piece'),
    ('LED-P12', 'LED Panel Light 12 W', 'Lights & LED', 'piece'),
    ('LED-P18', 'LED Panel Light 18 W', 'Lights & LED', 'piece'),
    ('LED-FL50', 'LED Flood Light 50 W', 'Lights & LED', 'piece'),
    ('LED-NIGHT', 'Night Lamp', 'Lights & LED', 'piece'),
    -- Wires
    ('WIRE-10', 'House Wire 1.0 sq mm', 'Wires & Cables', 'roll'),
    ('WIRE-15', 'House Wire 1.5 sq mm', 'Wires & Cables', 'roll'),
    ('WIRE-25', 'House Wire 2.5 sq mm', 'Wires & Cables', 'roll'),
    ('WIRE-40', 'House Wire 4.0 sq mm', 'Wires & Cables', 'roll'),
    ('WIRE-60', 'House Wire 6.0 sq mm', 'Wires & Cables', 'roll'),
    ('WIRE-FLEX', 'Flexible Twin Core Wire', 'Wires & Cables', 'meter'),
    -- Switches and sockets
    ('SW-1W', 'One Way Switch 6 A', 'Switches & Sockets', 'piece'),
    ('SW-2W', 'Two Way Switch 6 A', 'Switches & Sockets', 'piece'),
    ('SW-BELL', 'Bell Push Switch', 'Switches & Sockets', 'piece'),
    ('SW-16A', 'Power Switch 16 A', 'Switches & Sockets', 'piece'),
    ('SOC-6A', 'Socket 6 A', 'Switches & Sockets', 'piece'),
    ('SOC-16A', 'Socket 16 A', 'Switches & Sockets', 'piece'),
    ('SW-PLATE', 'Switch Plate', 'Switches & Sockets', 'piece'),
    ('SW-BOX', 'Switch Box', 'Switches & Sockets', 'piece'),
    ('FAN-REG', 'Fan Regulator', 'Switches & Sockets', 'piece'),
    -- Electrical items and accessories
    ('MCB-06', 'MCB 6 A', 'Electrical Items', 'piece'),
    ('MCB-16', 'MCB 16 A', 'Electrical Items', 'piece'),
    ('MCB-32', 'MCB 32 A', 'Electrical Items', 'piece'),
    ('EL-RCCB', 'RCCB 40 A', 'Electrical Items', 'piece'),
    ('EL-DB', 'Distribution Board', 'Electrical Items', 'piece'),
    ('FAN-CEIL', 'Ceiling Fan', 'Electrical Items', 'piece'),
    ('FAN-EXH', 'Exhaust Fan', 'Electrical Items', 'piece'),
    ('EL-BELL', 'Door Bell', 'Electrical Items', 'piece'),
    ('EA-HOLDER', 'Bulb Holder', 'Electrical Accessories', 'piece'),
    ('EA-ROSE', 'Ceiling Rose', 'Electrical Accessories', 'piece'),
    ('EA-PLUG6', 'Plug Top 6 A', 'Electrical Accessories', 'piece'),
    ('EA-PLUG16', 'Plug Top 16 A', 'Electrical Accessories', 'piece'),
    ('EA-EXT', 'Extension Board', 'Electrical Accessories', 'piece'),
    ('EA-TAPE', 'Insulation Tape', 'Electrical Accessories', 'piece'),
    ('EA-COND', 'PVC Conduit Pipe', 'Electrical Accessories', 'length'),
    ('EA-CASING', 'Casing Capping', 'Electrical Accessories', 'length'),
    ('EA-CLIP', 'Cable Clips', 'Electrical Accessories', 'packet'),
    -- Pumps and hardware
    ('PUMP-05', 'Water Pump 0.5 HP', 'Pumps & Motors', 'piece'),
    ('PUMP-10', 'Water Pump 1 HP', 'Pumps & Motors', 'piece'),
    ('HW-SCREW', 'Screws', 'Tools & Hardware', 'packet'),
    ('HW-PLUG', 'Wall Plugs', 'Tools & Hardware', 'packet'),
    ('HW-HACKSAW', 'Hacksaw Blade', 'Tools & Hardware', 'piece')
  ) as v
),
added as (
  insert into products (name, sku, category_id, unit)
  select i.name, i.sku, c.id, i.unit from items i join categories c on lower(c.name) = lower(i.category)
  on conflict do nothing
  returning id
)
insert into product_costs (product_id) select id from added;

commit;

select c.name as category, count(*) as items from products p join categories c on c.id = p.category_id group by c.name order by c.name;
