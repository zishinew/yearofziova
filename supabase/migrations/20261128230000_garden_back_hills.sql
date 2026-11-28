-- Flowers can grow on the two hills behind the front one too. Depth now runs from the back
-- hill's crest (-2) through the middle hill (-1) and the front hill (0) to the screen's foot (1),
-- so every flower already planted (0 to 1) stays where it is.
alter table public.garden_flowers drop constraint garden_flowers_depth_check;
alter table public.garden_flowers add constraint garden_flowers_depth_check check (depth >= -2 and depth <= 1);
