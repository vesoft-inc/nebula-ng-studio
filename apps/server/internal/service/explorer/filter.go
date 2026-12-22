package explorer

import (
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"

	"gorm.io/gorm/clause"
)

type listFilterField struct {
	column   string
	contains bool
}

var globalConfigListFields = map[string]listFilterField{
	"key":   {column: "key"},
	"value": {column: "value"},
}

var likeLiteral = strings.NewReplacer("!", "!!", "%", "!%", "_", "!_")

var snapshotListFields = map[string]listFilterField{
	"id":          {column: "id"},
	"name":        {column: "name", contains: true},
	"graph":       {column: "graph"},
	"schema_path": {column: "schema_path"},
}

func parseListFilter(raw string, allowedFields map[string]listFilterField) ([]clause.Expression, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, nil
	}
	var values map[string]*string
	if err := json.Unmarshal([]byte(raw), &values); err != nil {
		return nil, err
	}
	if values == nil {
		return nil, errors.New("filter must be a JSON object")
	}

	filters := make([]clause.Expression, 0, len(values))
	for _, name := range slices.Sorted(maps.Keys(values)) {
		field, ok := allowedFields[name]
		if !ok {
			return nil, fmt.Errorf("unsupported filter field %q", name)
		}
		value := values[name]
		if value == nil {
			return nil, fmt.Errorf("%s filter value must be a string", name)
		}
		column := clause.Column{Name: field.column}
		if field.contains {
			filters = append(filters, clause.Expr{
				SQL:  "? LIKE ? ESCAPE '!'",
				Vars: []any{column, "%" + likeLiteral.Replace(*value) + "%"},
			})
		} else {
			filters = append(filters, clause.Eq{Column: column, Value: *value})
		}
	}
	return filters, nil
}
