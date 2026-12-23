package response

type BaseResponse struct {
	Result int `json:"result"`
	Data   any `json:"data"`
}

var (
	// user define stats
	SUCCESS       = NewBaseResponse(0)
	FAIL          = NewBaseResponse(1)
	INVAILD_DATA  = NewBaseResponse(5)
	INVALID_TOKEN = NewBaseResponse(6)
	FORBIDDEN     = NewBaseResponse(7)

	NOT_FOUND         = NewBaseResponse(10)
	ARCHIVED_DOCUMENT = NewBaseResponse(11)
	VERSION_CONFLICT  = NewBaseResponse(12)
	FILE_TOO_LARGE    = NewBaseResponse(13)

	INVALID_LOGIN  = NewBaseResponse(100)
	DUPLICATE_USER = NewBaseResponse(102)
	DUPLICATE_TEAM = NewBaseResponse(103)
	// 같은 IP 에서 로그인에 연속으로 실패해 잠시 막힘
	TOO_MANY_LOGIN = NewBaseResponse(104)
)

func NewBaseResponse(result int) *BaseResponse {
	return &BaseResponse{
		Result: result,
	}
}

func (r *BaseResponse) Add(data any) *BaseResponse {
	n := NewBaseResponse(r.Result)
	n.Data = data
	return n
}
