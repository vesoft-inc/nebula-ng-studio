package utils

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestLoginReturnPath(t *testing.T) {
	for _, base := range []string{"", "/studio", "/team/studio"} {
		target := base + "/explorer/snapshots/a%2Fb?tab=x%2By#result"
		require.Equal(t, target, LoginReturnPath(base, target))
		for _, invalid := range []string{"https://other.example", "//other.example", base + "/LOGIN/", base + "/../other", base + "/%2e%2e/other", base + "/api-studio/health"} {
			require.Equal(t, base+"/console", LoginReturnPath(base, invalid), invalid)
		}
	}
	require.Equal(t, "/studio/console", LoginReturnPath("/studio", "/studio-other/console"))
}
