package controller

import (
	"net/http"
	"rotion/internal/transport/http-rest/http-utils/httperr"
	"rotion/internal/transport/http-rest/request"
	"rotion/internal/transport/http-rest/response"

	"github.com/gin-gonic/gin"
)

// GET /api/workspaces
func (c *Controller) HandleListWorkspaces(ctx *gin.Context) {
	list := c.ApiService.ListWorkspaces(principal(ctx))
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToWorkspaceListResponse(list)))
}

// GET /api/users
func (c *Controller) HandleListUsers(ctx *gin.Context) {
	list, err := c.ApiService.ListUsers(principal(ctx))
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToUserListResponse(list)))
}

// POST /api/users
func (c *Controller) HandleAddUser(ctx *gin.Context) {
	var req request.AddUserRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	u, err := c.ApiService.AddUser(principal(ctx), req.Name, req.ID, req.Password)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToAdminUserResponse(u)))
}

// DELETE /api/users/:idHash
func (c *Controller) HandleDeleteUser(ctx *gin.Context) {
	if err := c.ApiService.DeleteUser(principal(ctx), ctx.Param("idHash")); err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// PUT /api/users/:idHash/password
func (c *Controller) HandleResetPassword(ctx *gin.Context) {
	var req request.ResetPasswordRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	if err := c.ApiService.ResetPassword(principal(ctx), ctx.Param("idHash"), req.Password); err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// GET /api/admin/teams
func (c *Controller) HandleListTeams(ctx *gin.Context) {
	list, err := c.ApiService.ListTeams(principal(ctx))
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToTeamListResponse(list)))
}

// POST /api/admin/teams
func (c *Controller) HandleCreateTeam(ctx *gin.Context) {
	var req request.CreateTeamRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	team, err := c.ApiService.CreateTeam(principal(ctx), req.Name, req.MemberIDs)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToTeamResponse(team)))
}

// PATCH /api/admin/teams/:id
func (c *Controller) HandleUpdateTeam(ctx *gin.Context) {
	var req request.UpdateTeamRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	team, err := c.ApiService.UpdateTeam(principal(ctx), ctx.Param("id"), req.Name, req.MemberIDs)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToTeamResponse(team)))
}

// DELETE /api/admin/teams/:id
func (c *Controller) HandleDeleteTeam(ctx *gin.Context) {
	if err := c.ApiService.DeleteTeam(principal(ctx), ctx.Param("id")); err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS)
}

// GET /api/admin/uploads/unused
func (c *Controller) HandleListUnusedUploads(ctx *gin.Context) {
	report, err := c.ApiService.ListUnusedUploads(principal(ctx))
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.ToUnusedUploadReportResponse(report)))
}

// POST /api/admin/uploads/cleanup
func (c *Controller) HandleCleanupUploads(ctx *gin.Context) {
	var req request.CleanupUploadsRequest
	if err := ctx.ShouldBindJSON(&req); err != nil {
		ctx.Error(httperr.BADREQUEST.Add(err, response.INVAILD_DATA))
		return
	}
	count, size, err := c.ApiService.CleanupUploads(principal(ctx), req.IDs)
	if err != nil {
		serviceError(ctx, err)
		return
	}
	ctx.JSON(http.StatusOK, response.SUCCESS.Add(response.CleanupUploadsResponse{DeletedCount: count, DeletedSize: size}))
}
