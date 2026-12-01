package utils

import (
	"net/url"
	"path"
	"strings"
	"unicode"
)

// LoginReturnPath accepts a browser path inside this Studio deployment.
func LoginReturnPath(basePath, target string) string {
	base := path.Clean("/" + basePath)
	fallback := path.Join(base, "console")
	u, err := url.Parse(target)
	if err != nil || !strings.HasPrefix(target, "/") || strings.HasPrefix(target, "//") || u.IsAbs() || u.Host != "" {
		return fallback
	}
	if strings.Contains(u.Path, "\\") || strings.Contains(u.Path, "//") || strings.IndexFunc(u.Path, unicode.IsControl) >= 0 {
		return fallback
	}
	for _, segment := range strings.Split(u.Path, "/") {
		if segment == "." || segment == ".." {
			return fallback
		}
	}
	if base != "/" && u.Path != base && !strings.HasPrefix(u.Path, base+"/") {
		return fallback
	}
	page := strings.Trim(strings.TrimPrefix(u.Path, base), "/")
	if strings.EqualFold(page, "login") || strings.HasPrefix(page, "api-") {
		return fallback
	}
	return u.String()
}
