package httperr

import (
	"net/http"
	"rotion/internal/transport/http-rest/response"
)

type HttpError struct {
	Code         int
	BaseResponse *response.BaseResponse
	ErrMsg       string
}

const (
	NOT_FOUND_CODE    = http.StatusNotFound
	UNAUTHORIZED_CODE = http.StatusUnauthorized
	BADREQUEST_CODE   = http.StatusBadRequest
	FORBIDDEN_CODE    = http.StatusForbidden
	CONFLICT_CODE     = http.StatusConflict
	TOO_LARGE_CODE    = http.StatusRequestEntityTooLarge
	TOO_MANY_CODE     = http.StatusTooManyRequests
	INNER_ERROR_CODE  = http.StatusInternalServerError
)

var (
	// http status
	NOT_FOUND    = NewHttpError(NOT_FOUND_CODE)
	UNAUTHORIZED = NewHttpError(UNAUTHORIZED_CODE)
	BADREQUEST   = NewHttpError(BADREQUEST_CODE)
	FORBIDDEN    = NewHttpError(FORBIDDEN_CODE)
	CONFLICT     = NewHttpError(CONFLICT_CODE)
	TOO_LARGE    = NewHttpError(TOO_LARGE_CODE)
	TOO_MANY     = NewHttpError(TOO_MANY_CODE)
	INNER_ERROR  = NewHttpError(INNER_ERROR_CODE)
)

func NewHttpError(code int) *HttpError {
	return &HttpError{
		Code: code,
	}
}

func (h *HttpError) Error() string {
	return h.ErrMsg
}

func (h *HttpError) Add(err error, res *response.BaseResponse) *HttpError {
	n := NewHttpError(h.Code)
	if err != nil {
		n.ErrMsg = err.Error()
	}
	n.BaseResponse = res
	return n
}
