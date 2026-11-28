-- Migración 2: las 5 raíces sembradas tampoco se pueden archivar.
-- Se permite restaurarlas (archived 1 -> 0) para recuperar datos viejos.
CREATE TRIGGER trg_cuentas_protegida_no_archivar
BEFORE UPDATE OF archived ON cuentas
FOR EACH ROW
WHEN OLD.protegida = 1 AND OLD.archived = 0 AND NEW.archived = 1
BEGIN
    SELECT RAISE(ABORT, 'la cuenta raíz sembrada no se puede archivar');
END;
