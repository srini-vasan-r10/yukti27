-- The 14 partner logos carried on the home page are last year's sponsors, not
-- this year's. The site's own copy puts YUKTI '27 at the 29th edition, so those
-- rows belong to the 28th. This year's partners (29th) start empty and are
-- added as they sign; the hidden /sponsors-2027 page reads that edition only.
update public.sponsors
   set edition_number = 28
 where edition_number = 29;
