package utils

import (
	"encoding/base64"
	"testing"

	"github.com/emmansun/gmsm/sm4"
	"github.com/stretchr/testify/require"
)

func TestSm4DecryptRequiresCompleteCiphertextBlocks(t *testing.T) {
	encrypted, err := Sm4Encrypt([]byte("test credentials"), "")
	require.NoError(t, err)
	data, err := base64.StdEncoding.DecodeString(encrypted)
	require.NoError(t, err)

	for _, length := range []int{0, sm4.BlockSize - 1, sm4.BlockSize, len(data) - 1} {
		plaintext, err := Sm4Decrypt(base64.StdEncoding.EncodeToString(data[:length]), "")
		require.Error(t, err, "length %d", length)
		require.Nil(t, plaintext)
	}
}

func TestPKCS7UnpadRejectsInvalidInput(t *testing.T) {
	tests := []struct {
		name      string
		input     []byte
		blockSize int
	}{
		{name: "empty", blockSize: 4},
		{name: "partial block", input: []byte{3, 3, 3}, blockSize: 4},
		{name: "invalid block size", input: []byte{1}, blockSize: 0},
		{name: "invalid padding", input: []byte{0, 0, 1, 2}, blockSize: 4},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			plaintext, err := pkcs7Unpad(tt.input, tt.blockSize)
			require.Error(t, err)
			require.Nil(t, plaintext)
		})
	}
}
