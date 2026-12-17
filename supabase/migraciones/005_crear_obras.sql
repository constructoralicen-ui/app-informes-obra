-- 005: crea en la app las obras del campo "Obra" de ClickUp (Excel Campos Clickup).
-- No duplica las que ya existen (compara el nombre sin importar mayúsculas).
-- Santa Barbara no se incluye porque ya estaba creada.
insert into public.obras (nombre)
select n.nombre
from (values
  ('AGUADO 2889'),
  ('AH - LIMA 385 6to PISO'),
  ('CANTON'),
  ('CLUB SAN MARCOS'),
  ('ESTANCIA VIGIL'),
  ('FATIMA CASAUBON'),
  ('FATIMA FERRO'),
  ('FATIMA FERRO DORMIS'),
  ('FATIMA GALARCE'),
  ('FATIMA GARCIA IGARZA'),
  ('FATIMA LOREFICE'),
  ('GALERIA MARTINEZ'),
  ('OFICINA FERRO - CERRITO'),
  ('OFICINAS VILLA ADELINA'),
  ('PREDIO MUNI MALVINAS'),
  ('PREDIO QUIMICOS MERLO'),
  ('SERRANO 1004'),
  ('SIDRA DEL VALLE'),
  ('SMR - GC'),
  ('SMR - PD'),
  ('SMR - SPA'),
  ('SOM (P) - COMISARIA GRAND BOURG'),
  ('SOM (P) - LA HORQUETA'),
  ('SOM ALZAGA 2271'),
  ('SOM CLINICA CASEROS CENTRAL'),
  ('SOM CLINICA CASTELAR'),
  ('SOM CLINICA EL JAGUEL'),
  ('SOM CLINICA EZEIZA'),
  ('SOM CLINICA GONZALEZ CATAN'),
  ('SOM CLINICA LA PLATA'),
  ('SOM CLINICA QUILMES'),
  ('SOM CLINICA TALAR'),
  ('SOM CLINICA TEMPERLEY'),
  ('SOM CRISTIAN ROJAS'),
  ('SOM JORGE FRIAS'),
  ('SOM MARQUÉS DE MAR (MDQ)'),
  ('SOM MARQUÉS DEL LAGO (CBA)'),
  ('SOM MATIAS TESEIRA'),
  ('SOM NILDA'),
  ('SOM POLIDEPORTIVO'),
  ('SOM PREDIO HOTEL'),
  ('SOM VICTORIA TESEIRA'),
  ('SOM(P) - CANALES 5107 (WALTER)'),
  ('ST THOMAS P209'),
  ('UTH - BELGRANO 847'),
  ('UTH - CLUB COMUNICACIONES'),
  ('UTH - CONSTITUYENTES 1031 MORON'),
  ('UTH - CONSTITUYENTES ANEXO'),
  ('UTH - LIMA 265 -  ADICIONALES 4TO PISO'),
  ('UTH - LIMA 265 - PB ACCESO'),
  ('UTH - LIMA 265 - SG'),
  ('UTH - LIMA 385 8vo PISO - SG'),
  ('UTH - MONROE 2237'),
  ('UTH - PIEDRAS 330'),
  ('UTH_(P) - GOROSTIAGA 1711'),
  ('UTH_(P) - HELGUERA 2899 1A'),
  ('UTH_(P) - O''HIGGINS 1865 PISO 22')
) as n(nombre)
where not exists (
  select 1 from public.obras o where lower(trim(o.nombre)) = lower(trim(n.nombre))
);

select count(*) as obras_en_total from public.obras;
